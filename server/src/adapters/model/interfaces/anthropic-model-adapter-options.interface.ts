import type { MessagesCreateFunction } from '../types/messages-create-function.type';

export interface AnthropicModelAdapterOptions {
  readonly messagesCreate: MessagesCreateFunction;
}
