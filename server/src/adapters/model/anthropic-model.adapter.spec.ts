import Anthropic from '@anthropic-ai/sdk';
import { ModelRefusedError } from '../../core/model/errors/model-refused.error';
import { ModelUnavailableError } from '../../core/model/errors/model-unavailable.error';
import type { ModelRequest } from '../../core/model/interfaces/model-request.interface';
import { AnthropicModelAdapter } from './anthropic-model.adapter';
import type { MessagesCreateFunction } from './types/messages-create-function.type';

const FAKE_API_KEY = 'sk-ant-api03-fake-key-that-must-never-leak';

const CALCULATOR_TOOL = {
  name: 'evaluate_expression',
  description: 'Evaluate math.',
  parameters: { type: 'object', properties: { expression: { type: 'string' } }, required: ['expression'] },
};

function textBlock(text: string): Anthropic.TextBlock {
  return { type: 'text', text, citations: null };
}

function toolUseBlock(id: string, name: string, input: unknown): Anthropic.ToolUseBlock {
  return { type: 'tool_use', id, name, input, caller: { type: 'direct' } };
}

function thinkingBlock(thinking: string): Anthropic.ThinkingBlock {
  return { type: 'thinking', thinking, signature: 'signature' };
}

function cannedMessage(
  content: Anthropic.ContentBlock[],
  stopReason: Anthropic.StopReason = 'end_turn',
  stopDetails: Anthropic.RefusalStopDetails | null = null,
): Anthropic.Message {
  return {
    id: 'msg_test',
    type: 'message',
    role: 'assistant',
    model: 'claude-haiku-5-5',
    container: null,
    diagnostics: null,
    content,
    stop_reason: stopReason,
    stop_details: stopDetails,
    stop_sequence: null,
    usage: {
      cache_creation: null,
      cache_creation_input_tokens: null,
      cache_read_input_tokens: null,
      inference_geo: null,
      input_tokens: 10,
      output_tokens: 5,
      output_tokens_details: null,
      server_tool_use: null,
      service_tier: null,
      speed: null,
    },
  };
}

function adapterReturning(message: Anthropic.Message): {
  adapter: AnthropicModelAdapter;
  capturedParams: Anthropic.MessageCreateParamsNonStreaming[];
} {
  const capturedParams: Anthropic.MessageCreateParamsNonStreaming[] = [];
  const messagesCreate: MessagesCreateFunction = async (params) => {
    capturedParams.push(params);
    return message;
  };
  return { adapter: new AnthropicModelAdapter({ messagesCreate }), capturedParams };
}

function adapterThrowing(error: unknown): AnthropicModelAdapter {
  return new AnthropicModelAdapter({
    messagesCreate: async () => {
      throw error;
    },
  });
}

async function sendAndCapture(request: Partial<ModelRequest>): Promise<Anthropic.MessageCreateParamsNonStreaming> {
  const { adapter, capturedParams } = adapterReturning(cannedMessage([textBlock('ok')]));
  await adapter.chat({ modelName: 'claude-haiku-5-5', messages: [{ role: 'user', content: 'hi' }], tools: [], ...request });
  return capturedParams[0];
}

function errorBody(type: string, message: string): Record<string, unknown> {
  return { type: 'error', error: { type, message } };
}

function headersCarryingTheKey(): Headers {
  return new Headers({ 'x-api-key': FAKE_API_KEY, 'request-id': 'req_test' });
}

describe('AnthropicModelAdapter', () => {
  it('sends the model, limits, disabled thinking, low effort, and no sampling fields', async () => {
    const params = await sendAndCapture({});

    expect(params.model).toBe('claude-haiku-5-5');
    expect(params.max_tokens).toBe(4096);
    expect(params.thinking).toEqual({ type: 'disabled' });
    expect(params.output_config).toEqual({ effort: 'low' });
    expect(params).not.toHaveProperty('temperature');
    expect(params).not.toHaveProperty('top_p');
    expect(params).not.toHaveProperty('top_k');
    expect(params).not.toHaveProperty('tools');
    expect(params).not.toHaveProperty('tool_choice');
    expect(params).not.toHaveProperty('system');
  });

  it('puts the leading system message in the top-level system field with cache_control', async () => {
    const params = await sendAndCapture({
      messages: [
        { role: 'system', content: 'rules' },
        { role: 'user', content: 'hi' },
      ],
    });

    expect(params.system).toEqual([{ type: 'text', text: 'rules', cache_control: { type: 'ephemeral' } }]);
    expect(params.messages).toEqual([{ role: 'user', content: 'hi' }]);
    expect(params.messages[0].role).toBe('user');
  });

  it('pairs several tool calls with tool_result blocks in one user message', async () => {
    const params = await sendAndCapture({
      tools: [CALCULATOR_TOOL],
      messages: [
        { role: 'system', content: 'rules' },
        { role: 'user', content: 'what are 1+1 and 2+2?' },
        {
          role: 'assistant',
          content: '',
          toolCalls: [
            { name: 'evaluate_expression', arguments: { expression: '1+1' } },
            { name: 'evaluate_expression', arguments: { expression: '2+2' } },
          ],
        },
        { role: 'tool', toolName: 'evaluate_expression', content: '1+1 = 2' },
        { role: 'tool', toolName: 'evaluate_expression', content: '2+2 = 4' },
      ],
    });

    expect(params.messages).toEqual([
      { role: 'user', content: 'what are 1+1 and 2+2?' },
      {
        role: 'assistant',
        content: [
          { type: 'tool_use', id: 'toolu_curbie_2_0', name: 'evaluate_expression', input: { expression: '1+1' } },
          { type: 'tool_use', id: 'toolu_curbie_2_1', name: 'evaluate_expression', input: { expression: '2+2' } },
        ],
      },
      {
        role: 'user',
        content: [
          { type: 'tool_result', tool_use_id: 'toolu_curbie_2_0', content: '1+1 = 2' },
          { type: 'tool_result', tool_use_id: 'toolu_curbie_2_1', content: '2+2 = 4' },
        ],
      },
    ]);
  });

  it('renders tool calls and results as plain text when the request has no tools', async () => {
    const params = await sendAndCapture({
      tools: [],
      responseSchema: { type: 'object', additionalProperties: false },
      messages: [
        { role: 'system', content: 'rules' },
        { role: 'user', content: 'what are 1+1 and 2+2?' },
        {
          role: 'assistant',
          content: 'Let me work that out.',
          toolCalls: [
            { name: 'evaluate_expression', arguments: { expression: '1+1' } },
            { name: 'evaluate_expression', arguments: { expression: '2+2' } },
          ],
        },
        { role: 'tool', toolName: 'evaluate_expression', content: '1+1 = 2' },
        { role: 'tool', toolName: 'evaluate_expression', content: '2+2 = 4' },
        { role: 'system', content: 'Finalize now.' },
      ],
    });

    expect(params.messages).toEqual([
      { role: 'user', content: 'what are 1+1 and 2+2?' },
      {
        role: 'assistant',
        content:
          'Let me work that out.\nCalled tool evaluate_expression with {"expression":"1+1"}.\nCalled tool evaluate_expression with {"expression":"2+2"}.',
      },
      {
        role: 'user',
        content: 'Result from evaluate_expression: 1+1 = 2\n\nResult from evaluate_expression: 2+2 = 4',
      },
      { role: 'system', content: 'Finalize now.' },
    ]);
    expect(params).not.toHaveProperty('tools');
  });

  it('throws when a tool message has no matching call', async () => {
    const { adapter, capturedParams } = adapterReturning(cannedMessage([textBlock('ok')]));
    const orphanedToolResult: ModelRequest = {
      modelName: 'claude-haiku-5-5',
      tools: [CALCULATOR_TOOL],
      messages: [
        { role: 'user', content: 'hi' },
        { role: 'tool', toolName: 'evaluate_expression', content: '1+1 = 2' },
      ],
    };

    const rejection = adapter.chat(orphanedToolResult);

    await expect(rejection).rejects.toThrow(/evaluate_expression.*no matching tool call/);
    await expect(rejection).rejects.not.toBeInstanceOf(ModelUnavailableError);
    await expect(adapter.chat({ ...orphanedToolResult, tools: [] })).rejects.toThrow(/no matching tool call/);
    expect(capturedParams).toEqual([]);
  });

  it('sends a system message after a user turn as a mid-conversation system message', async () => {
    const params = await sendAndCapture({
      tools: [],
      messages: [
        { role: 'system', content: 'rules' },
        { role: 'user', content: 'hi' },
        { role: 'system', content: 'Finalize now.' },
      ],
    });

    expect(params.messages).toEqual([
      { role: 'user', content: 'hi' },
      { role: 'system', content: 'Finalize now.' },
    ]);
  });

  it('sends a system message after an assistant turn as a user text turn', async () => {
    const params = await sendAndCapture({
      tools: [],
      messages: [
        { role: 'system', content: 'rules' },
        { role: 'user', content: 'hi' },
        { role: 'system', content: 'Finalize now.' },
        { role: 'assistant', content: '{"bad":true}', toolCalls: [] },
        { role: 'system', content: 'Rejected: missing category.' },
      ],
    });

    expect(params.messages).toEqual([
      { role: 'user', content: 'hi' },
      { role: 'system', content: 'Finalize now.' },
      { role: 'assistant', content: '{"bad":true}' },
      { role: 'user', content: 'Rejected: missing category.' },
    ]);
  });

  it('sends an empty finalize reply before the rejection notice as a placeholder assistant turn', async () => {
    const params = await sendAndCapture({
      tools: [],
      messages: [
        { role: 'system', content: 'rules' },
        { role: 'user', content: 'hi' },
        { role: 'system', content: 'Finalize now.' },
        { role: 'assistant', content: '', toolCalls: [] },
        { role: 'system', content: 'Rejected: not JSON.' },
      ],
    });

    expect(params.messages).toEqual([
      { role: 'user', content: 'hi' },
      { role: 'system', content: 'Finalize now.' },
      { role: 'assistant', content: '(empty reply)' },
      { role: 'user', content: 'Rejected: not JSON.' },
    ]);
  });

  it('maps tools to name, description, input_schema with tool_choice auto', async () => {
    const params = await sendAndCapture({ tools: [CALCULATOR_TOOL] });

    expect(params.tools).toEqual([
      { name: 'evaluate_expression', description: 'Evaluate math.', input_schema: CALCULATOR_TOOL.parameters },
    ]);
    expect(params.tool_choice).toEqual({ type: 'auto' });
  });

  it('refuses a tool whose parameters are not an object schema', async () => {
    const { adapter } = adapterReturning(cannedMessage([textBlock('ok')]));

    await expect(
      adapter.chat({
        modelName: 'claude-haiku-5-5',
        messages: [{ role: 'user', content: 'hi' }],
        tools: [{ name: 'broken', description: 'Broken.', parameters: { type: 'string' } }],
      }),
    ).rejects.toThrow(/broken.*object/);
  });

  it('maps responseSchema to output_config.format json_schema', async () => {
    const schema = { type: 'object', properties: { text: { type: 'string' } }, additionalProperties: false };

    const params = await sendAndCapture({ tools: [], responseSchema: schema });

    expect(params.output_config).toEqual({ effort: 'low', format: { type: 'json_schema', schema } });
  });

  it('joins text blocks into content and turns tool_use blocks into toolCalls', async () => {
    const { adapter } = adapterReturning(
      cannedMessage(
        [
          thinkingBlock('private reasoning'),
          textBlock('Working '),
          toolUseBlock('toolu_1', 'evaluate_expression', { expression: '1+1' }),
          textBlock('on it.'),
          toolUseBlock('toolu_2', 'evaluate_expression', 'not an object'),
        ],
        'tool_use',
      ),
    );

    const response = await adapter.chat({
      modelName: 'claude-haiku-5-5',
      messages: [{ role: 'user', content: 'hi' }],
      tools: [CALCULATOR_TOOL],
    });

    expect(response).toEqual({
      content: 'Working on it.',
      toolCalls: [
        { name: 'evaluate_expression', arguments: { expression: '1+1' } },
        { name: 'evaluate_expression', arguments: {} },
      ],
    });
  });

  it('throws ModelRefusedError on stop_reason refusal', async () => {
    const { adapter } = adapterReturning(
      cannedMessage([textBlock('partial')], 'refusal', {
        type: 'refusal',
        category: 'general_harms',
        explanation: 'Not something I can help with.',
      }),
    );

    const rejection = adapter.chat({ modelName: 'claude-haiku-5-5', messages: [{ role: 'user', content: 'hi' }], tools: [] });

    await expect(rejection).rejects.toBeInstanceOf(ModelRefusedError);
    await expect(rejection).rejects.toThrow(/general_harms/);
  });

  it('returns partial content on stop_reason max_tokens', async () => {
    const { adapter } = adapterReturning(cannedMessage([textBlock('The answer is cut')], 'max_tokens'));

    const response = await adapter.chat({ modelName: 'claude-haiku-5-5', messages: [{ role: 'user', content: 'hi' }], tools: [] });

    expect(response).toEqual({ content: 'The answer is cut', toolCalls: [] });
  });

  describe('maps SDK errors to ModelUnavailableError naming the cause without the key', () => {
    const cases: readonly [string, () => Error, RegExp][] = [
      [
        'AuthenticationError',
        () => new Anthropic.AuthenticationError(401, errorBody('authentication_error', 'invalid x-api-key'), undefined, headersCarryingTheKey()),
        /authentication/i,
      ],
      [
        'PermissionDeniedError',
        () => new Anthropic.PermissionDeniedError(403, errorBody('permission_error', 'no access'), undefined, headersCarryingTheKey()),
        /permission.*403/i,
      ],
      [
        'RateLimitError',
        () => new Anthropic.RateLimitError(429, errorBody('rate_limit_error', 'slow down'), undefined, headersCarryingTheKey()),
        /rate limit/i,
      ],
      [
        'BadRequestError',
        () =>
          new Anthropic.BadRequestError(400, errorBody('invalid_request_error', 'credit balance is too low'), undefined, headersCarryingTheKey()),
        /400.*credit balance is too low/,
      ],
      ['APIConnectionTimeoutError', () => new Anthropic.APIConnectionTimeoutError(), /timed out/i],
      ['APIConnectionError', () => new Anthropic.APIConnectionError({ message: 'Connection error.' }), /connect.*\(Connection error\)\.$/i],
      [
        'another APIError',
        () => new Anthropic.InternalServerError(529, errorBody('overloaded_error', 'Overloaded'), undefined, headersCarryingTheKey()),
        /529.*Overloaded/,
      ],
    ];

    it.each(cases)('%s', async (_name, createError, expectedMessage) => {
      const rejection = adapterThrowing(createError()).chat({
        modelName: 'claude-haiku-5-5',
        messages: [{ role: 'user', content: 'hi' }],
        tools: [],
      });

      await expect(rejection).rejects.toBeInstanceOf(ModelUnavailableError);
      await expect(rejection).rejects.toThrow(expectedMessage);
      const caughtMessage = await rejection.then(
        () => '',
        (caught: Error) => caught.message,
      );
      expect(caughtMessage).not.toContain(FAKE_API_KEY);
    });
  });

  it('rethrows errors that are not from the SDK unchanged', async () => {
    const programmingError = new TypeError('boom');

    await expect(
      adapterThrowing(programmingError).chat({ modelName: 'claude-haiku-5-5', messages: [{ role: 'user', content: 'hi' }], tools: [] }),
    ).rejects.toBe(programmingError);
  });
});
