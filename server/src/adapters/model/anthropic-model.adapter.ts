import Anthropic from '@anthropic-ai/sdk';
import { ANTHROPIC_EFFORT, ANTHROPIC_MAX_OUTPUT_TOKENS } from '../../constants';
import { ModelRefusedError } from '../../core/model/errors/model-refused.error';
import { ModelUnavailableError } from '../../core/model/errors/model-unavailable.error';
import type { ModelPort } from '../../core/model/interfaces/model-port.interface';
import type { ModelRequest } from '../../core/model/interfaces/model-request.interface';
import type { ModelResponse } from '../../core/model/interfaces/model-response.interface';
import type { ToolDefinition } from '../../core/model/interfaces/tool-definition.interface';
import { toAnthropicConversation } from './anthropic-message.mapper';
import type { AnthropicModelAdapterOptions } from './interfaces/anthropic-model-adapter-options.interface';

export class AnthropicModelAdapter implements ModelPort {
  constructor(private readonly options: AnthropicModelAdapterOptions) {}

  async chat(request: ModelRequest): Promise<ModelResponse> {
    const message = await this.send(buildMessageCreateParams(request));
    return parseAnthropicMessage(message);
  }

  private async send(params: Anthropic.MessageCreateParamsNonStreaming): Promise<Anthropic.Message> {
    try {
      return await this.options.messagesCreate(params);
    } catch (error) {
      throw toModelUnavailableError(error);
    }
  }
}

function buildMessageCreateParams(request: ModelRequest): Anthropic.MessageCreateParamsNonStreaming {
  const hasTools = request.tools.length > 0;
  const conversation = toAnthropicConversation(request.messages, { hasTools });
  return {
    model: request.modelName,
    max_tokens: ANTHROPIC_MAX_OUTPUT_TOKENS,
    thinking: { type: 'disabled' },
    output_config: {
      effort: ANTHROPIC_EFFORT,
      ...(request.responseSchema !== undefined ? { format: { type: 'json_schema', schema: request.responseSchema } } : {}),
    },
    ...(conversation.system !== undefined ? { system: conversation.system } : {}),
    messages: conversation.messages,
    ...(hasTools ? { tools: request.tools.map(toAnthropicTool), tool_choice: { type: 'auto' } } : {}),
  };
}

function toAnthropicTool(tool: ToolDefinition): Anthropic.Tool {
  if (tool.parameters.type !== 'object') {
    throw new Error(`The ${tool.name} tool's parameters must be an object schema.`);
  }
  return { name: tool.name, description: tool.description, input_schema: { ...tool.parameters, type: 'object' } };
}

function parseAnthropicMessage(message: Anthropic.Message): ModelResponse {
  if (message.stop_reason === 'refusal') throw new ModelRefusedError(describeRefusal(message.stop_details));
  const content = message.content
    .filter((block): block is Anthropic.TextBlock => block.type === 'text')
    .map((block) => block.text)
    .join('');
  const toolCalls = message.content
    .filter((block): block is Anthropic.ToolUseBlock => block.type === 'tool_use')
    .map((block) => ({ name: block.name, arguments: toToolArguments(block.input) }));
  return { content, toolCalls };
}

function describeRefusal(stopDetails: Anthropic.RefusalStopDetails | null): string {
  const category = stopDetails?.category ?? 'no category';
  const explanation = stopDetails?.explanation ?? 'no explanation';
  return `Claude declined to answer (${category}): ${explanation}`;
}

function toToolArguments(input: unknown): Record<string, unknown> {
  if (typeof input !== 'object' || input === null || Array.isArray(input)) return {};
  return input as Record<string, unknown>;
}

function toModelUnavailableError(error: unknown): unknown {
  if (error instanceof Anthropic.APIConnectionTimeoutError) {
    return new ModelUnavailableError('the Anthropic API timed out.');
  }
  if (error instanceof Anthropic.APIConnectionError) {
    return new ModelUnavailableError(`could not connect to the Anthropic API (${error.message.replace(/[.\s]+$/, '')}).`);
  }
  if (error instanceof Anthropic.AuthenticationError) {
    return new ModelUnavailableError('the Anthropic API rejected the API key (HTTP 401, authentication failed).');
  }
  if (error instanceof Anthropic.PermissionDeniedError) {
    return new ModelUnavailableError(`the Anthropic API denied permission (HTTP 403): ${describeApiError(error)}`);
  }
  if (error instanceof Anthropic.RateLimitError) {
    return new ModelUnavailableError(`the Anthropic API rate limit was reached (HTTP 429): ${describeApiError(error)}`);
  }
  if (error instanceof Anthropic.BadRequestError) {
    return new ModelUnavailableError(`the Anthropic API rejected the request (HTTP 400): ${describeApiError(error)}`);
  }
  if (error instanceof Anthropic.APIError) {
    return new ModelUnavailableError(`the Anthropic API returned HTTP ${error.status ?? 'without a status'}: ${describeApiError(error)}`);
  }
  return error;
}

function describeApiError(error: InstanceType<typeof Anthropic.APIError>): string {
  return error.apiMessage ?? error.message;
}
