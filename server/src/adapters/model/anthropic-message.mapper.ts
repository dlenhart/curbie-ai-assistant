import type Anthropic from '@anthropic-ai/sdk';
import { EMPTY_ASSISTANT_REPLY_PLACEHOLDER } from '../../constants';
import type { ToolCallRequest } from '../../core/model/interfaces/tool-call-request.interface';
import type { ChatMessage } from '../../core/model/types/chat-message.type';
import type { AnthropicConversation } from './interfaces/anthropic-conversation.interface';
import type { CollectedToolResult } from './interfaces/collected-tool-result.interface';
import type { AnthropicConversationOptions } from './interfaces/anthropic-conversation-options.interface';

export function toAnthropicConversation(
  chatMessages: readonly ChatMessage[],
  options: AnthropicConversationOptions,
): AnthropicConversation {
  const leadingSystemCount = countLeadingSystemMessages(chatMessages);
  const firstUserIndex = findFirstUserIndex(chatMessages, leadingSystemCount);
  const messages = placeSystemMessages(renderTurns(chatMessages, firstUserIndex, options));
  assertSendableOrder(messages);
  const systemText = chatMessages
    .slice(0, leadingSystemCount)
    .map((message) => message.content)
    .join('\n\n');
  if (systemText === '') return { messages };
  return { system: [{ type: 'text', text: systemText, cache_control: { type: 'ephemeral' } }], messages };
}

function assertSendableOrder(messages: readonly Anthropic.MessageParam[]): void {
  if (messages.length === 0) throw new Error('The conversation has no turns to send after the system prompt.');
  if (messages[messages.length - 1].role === 'assistant') {
    throw new Error('The conversation ends on an assistant turn, which the Anthropic API rejects.');
  }
}

function countLeadingSystemMessages(chatMessages: readonly ChatMessage[]): number {
  const firstNonSystemIndex = chatMessages.findIndex((message) => message.role !== 'system');
  return firstNonSystemIndex === -1 ? chatMessages.length : firstNonSystemIndex;
}

function findFirstUserIndex(chatMessages: readonly ChatMessage[], startIndex: number): number {
  let index = startIndex;
  while (index < chatMessages.length && chatMessages[index].role === 'assistant') index++;
  return index;
}

function renderTurns(
  chatMessages: readonly ChatMessage[],
  startIndex: number,
  options: AnthropicConversationOptions,
): Anthropic.MessageParam[] {
  const turns: Anthropic.MessageParam[] = [];
  let index = startIndex;
  while (index < chatMessages.length) {
    const message = chatMessages[index];
    if (message.role === 'tool') {
      throw new Error(`The ${message.toolName} tool result has no matching tool call.`);
    }
    if (message.role === 'assistant' && message.toolCalls.length > 0) {
      const toolUseIds = message.toolCalls.map((_call, callIndex) => `toolu_curbie_${index}_${callIndex}`);
      const results = collectToolResults(chatMessages, index + 1, message.toolCalls);
      turns.push(
        options.hasTools
          ? toolCallTurnAsBlocks(message.content, message.toolCalls, toolUseIds)
          : toolCallTurnAsText(message.content, message.toolCalls),
        options.hasTools ? toolResultTurnAsBlocks(results, toolUseIds) : toolResultTurnAsText(results),
      );
      index += 1 + results.length;
      continue;
    }
    turns.push(renderPlainTurn(message));
    index++;
  }
  return turns;
}

function renderPlainTurn(message: Exclude<ChatMessage, { role: 'tool' }>): Anthropic.MessageParam {
  if (message.role === 'assistant' && isBlank(message.content)) {
    return { role: 'assistant', content: EMPTY_ASSISTANT_REPLY_PLACEHOLDER };
  }
  return { role: message.role, content: message.content };
}

function isBlank(text: string): boolean {
  return text.trim() === '';
}

function collectToolResults(
  chatMessages: readonly ChatMessage[],
  startIndex: number,
  toolCalls: readonly ToolCallRequest[],
): CollectedToolResult[] {
  return toolCalls.map((call, callIndex) => {
    const candidate = chatMessages[startIndex + callIndex];
    if (candidate?.role !== 'tool') throw new Error(`The ${call.name} tool call has no result.`);
    if (candidate.toolName !== call.name) {
      throw new Error(`The ${candidate.toolName} tool result does not match the ${call.name} tool call.`);
    }
    return candidate;
  });
}

function toolCallTurnAsBlocks(
  content: string,
  toolCalls: readonly ToolCallRequest[],
  toolUseIds: readonly string[],
): Anthropic.MessageParam {
  const textBlocks: Anthropic.TextBlockParam[] = isBlank(content) ? [] : [{ type: 'text', text: content }];
  const toolUseBlocks: Anthropic.ToolUseBlockParam[] = toolCalls.map((call, callIndex) => ({
    type: 'tool_use',
    id: toolUseIds[callIndex],
    name: call.name,
    input: call.arguments,
  }));
  return { role: 'assistant', content: [...textBlocks, ...toolUseBlocks] };
}

function toolCallTurnAsText(content: string, toolCalls: readonly ToolCallRequest[]): Anthropic.MessageParam {
  const callLines = toolCalls.map((call) => `Called tool ${call.name} with ${JSON.stringify(call.arguments)}.`);
  const lines = isBlank(content) ? callLines : [content, ...callLines];
  return { role: 'assistant', content: lines.join('\n') };
}

function toolResultTurnAsBlocks(
  results: readonly CollectedToolResult[],
  toolUseIds: readonly string[],
): Anthropic.MessageParam {
  return {
    role: 'user',
    content: results.map((result, resultIndex) => ({
      type: 'tool_result',
      tool_use_id: toolUseIds[resultIndex],
      content: result.content,
    })),
  };
}

function toolResultTurnAsText(results: readonly CollectedToolResult[]): Anthropic.MessageParam {
  return {
    role: 'user',
    content: results.map((result) => `Result from ${result.toolName}: ${result.content}`).join('\n\n'),
  };
}

function placeSystemMessages(turns: readonly Anthropic.MessageParam[]): Anthropic.MessageParam[] {
  const placed: Anthropic.MessageParam[] = [];
  turns.forEach((turn, index) => {
    if (turn.role !== 'system') {
      placed.push(turn);
      return;
    }
    const isAfterUserTurn = placed[placed.length - 1]?.role === 'user';
    const nextTurn = turns[index + 1];
    const isLastOrBeforeAssistantTurn = nextTurn === undefined || nextTurn.role === 'assistant';
    placed.push(isAfterUserTurn && isLastOrBeforeAssistantTurn ? turn : { role: 'user', content: turn.content });
  });
  return placed;
}
