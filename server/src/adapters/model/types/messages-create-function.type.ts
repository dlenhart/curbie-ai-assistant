import type Anthropic from '@anthropic-ai/sdk';

export type MessagesCreateFunction = (params: Anthropic.MessageCreateParamsNonStreaming) => Promise<Anthropic.Message>;
