import type Anthropic from '@anthropic-ai/sdk';

export interface AnthropicConversation {
  readonly system?: Anthropic.TextBlockParam[];
  readonly messages: Anthropic.MessageParam[];
}
