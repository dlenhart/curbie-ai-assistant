import { Logger } from '@nestjs/common';
import { CHAT_ERROR_MESSAGES } from '../../constants';
import type { ConversationOrchestrator } from '../../core/conversation/conversation.orchestrator';
import { ModelRefusedError } from '../../core/model/errors/model-refused.error';
import { ModelUnavailableError } from '../../core/model/errors/model-unavailable.error';
import { SerialTaskQueue } from '../../core/shared/serial-task.queue';
import { ChatGateway } from './chat.gateway';

function gatewayThatFailsWith(error: Error): ChatGateway {
  const orchestrator = { handleUserMessage: async () => Promise.reject(error) } as unknown as ConversationOrchestrator;
  return new ChatGateway(orchestrator, new SerialTaskQueue());
}

describe('ChatGateway', () => {
  beforeEach(() => {
    jest.spyOn(Logger.prototype, 'warn').mockImplementation(() => undefined);
  });

  afterEach(() => jest.restoreAllMocks());

  const payload = { conversationId: 'c1', text: 'hello' };

  it('replies with the refusal message when the model refuses', async () => {
    const reply = await gatewayThatFailsWith(new ModelRefusedError('refused')).handleUserMessage(payload);

    expect(reply).toEqual({ event: 'chat_error', data: { message: CHAT_ERROR_MESSAGES.modelRefused } });
    expect(CHAT_ERROR_MESSAGES.modelRefused).toBe("Curbie can't help with that one.");
  });

  it('keeps reporting an unavailable model', async () => {
    const reply = await gatewayThatFailsWith(new ModelUnavailableError('down')).handleUserMessage(payload);

    expect(reply).toEqual({ event: 'chat_error', data: { message: "The model isn't responding: down" } });
  });
});
