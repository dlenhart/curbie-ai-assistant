import { toAnthropicConversation } from './anthropic-message.mapper';

describe('toAnthropicConversation', () => {
  it('joins several leading system messages into one cached system block', () => {
    const conversation = toAnthropicConversation(
      [
        { role: 'system', content: 'rules' },
        { role: 'system', content: 'more rules' },
        { role: 'user', content: 'hi' },
      ],
      { hasTools: false },
    );

    expect(conversation.system).toEqual([{ type: 'text', text: 'rules\n\nmore rules', cache_control: { type: 'ephemeral' } }]);
    expect(conversation.messages).toEqual([{ role: 'user', content: 'hi' }]);
  });

  it('leaves out the system field when there is no leading system message', () => {
    const conversation = toAnthropicConversation([{ role: 'user', content: 'hi' }], { hasTools: false });

    expect(conversation.system).toBeUndefined();
  });

  it('drops assistant turns before the first user turn, which a history window can leave', () => {
    const conversation = toAnthropicConversation(
      [
        { role: 'system', content: 'rules' },
        { role: 'assistant', content: 'an old reply', toolCalls: [] },
        { role: 'user', content: 'hi' },
      ],
      { hasTools: false },
    );

    expect(conversation.messages).toEqual([{ role: 'user', content: 'hi' }]);
  });

  it('keeps the assistant text before its tool_use blocks', () => {
    const conversation = toAnthropicConversation(
      [
        { role: 'user', content: 'hi' },
        { role: 'assistant', content: 'Checking.', toolCalls: [{ name: 'current_time', arguments: {} }] },
        { role: 'tool', toolName: 'current_time', content: '09:00' },
      ],
      { hasTools: true },
    );

    expect(conversation.messages[1]).toEqual({
      role: 'assistant',
      content: [
        { type: 'text', text: 'Checking.' },
        { type: 'tool_use', id: 'toolu_curbie_1_0', name: 'current_time', input: {} },
      ],
    });
  });

  it('sends a blank plain assistant reply as a fixed placeholder so the API accepts it', () => {
    const conversation = toAnthropicConversation(
      [
        { role: 'user', content: '1: Pancakes' },
        { role: 'assistant', content: ' \n', toolCalls: [] },
        { role: 'system', content: 'Rejected: no labels.' },
      ],
      { hasTools: false },
    );

    expect(conversation.messages[1]).toEqual({ role: 'assistant', content: '(empty reply)' });
  });

  it('leaves out a whitespace-only text block before tool_use blocks', () => {
    const conversation = toAnthropicConversation(
      [
        { role: 'user', content: 'hi' },
        { role: 'assistant', content: '\n', toolCalls: [{ name: 'current_time', arguments: {} }] },
        { role: 'tool', toolName: 'current_time', content: '09:00' },
      ],
      { hasTools: true },
    );

    expect(conversation.messages[1]).toEqual({
      role: 'assistant',
      content: [{ type: 'tool_use', id: 'toolu_curbie_1_0', name: 'current_time', input: {} }],
    });
  });

  it('leaves out whitespace-only assistant text from the plain-text tool call turn', () => {
    const conversation = toAnthropicConversation(
      [
        { role: 'user', content: 'hi' },
        { role: 'assistant', content: '  ', toolCalls: [{ name: 'current_time', arguments: {} }] },
        { role: 'tool', toolName: 'current_time', content: '09:00' },
      ],
      { hasTools: false },
    );

    expect(conversation.messages[1]).toEqual({ role: 'assistant', content: 'Called tool current_time with {}.' });
  });

  it.each([true, false])('throws when a tool call has no result (hasTools %s)', (hasTools) => {
    expect(() =>
      toAnthropicConversation(
        [
          { role: 'user', content: 'hi' },
          {
            role: 'assistant',
            content: '',
            toolCalls: [
              { name: 'current_time', arguments: {} },
              { name: 'evaluate_expression', arguments: { expression: '1+1' } },
            ],
          },
          { role: 'tool', toolName: 'current_time', content: '09:00' },
          { role: 'system', content: 'Finalize now.' },
        ],
        { hasTools },
      ),
    ).toThrow(/evaluate_expression.*no result/);
  });

  it('throws when a tool result names a different tool than its call', () => {
    expect(() =>
      toAnthropicConversation(
        [
          { role: 'user', content: 'hi' },
          { role: 'assistant', content: '', toolCalls: [{ name: 'current_time', arguments: {} }] },
          { role: 'tool', toolName: 'evaluate_expression', content: '2' },
        ],
        { hasTools: true },
      ),
    ).toThrow(/evaluate_expression.*current_time/);
  });

  it('throws when more tool results arrive than there were calls', () => {
    expect(() =>
      toAnthropicConversation(
        [
          { role: 'user', content: 'hi' },
          { role: 'assistant', content: '', toolCalls: [{ name: 'current_time', arguments: {} }] },
          { role: 'tool', toolName: 'current_time', content: '09:00' },
          { role: 'tool', toolName: 'current_time', content: '09:01' },
        ],
        { hasTools: true },
      ),
    ).toThrow(/current_time.*no matching tool call/);
  });

  it('sends the earlier of two back-to-back system messages as a user turn so the later one can stay a system message', () => {
    const conversation = toAnthropicConversation(
      [
        { role: 'user', content: 'hi' },
        { role: 'system', content: 'first' },
        { role: 'system', content: 'second' },
      ],
      { hasTools: false },
    );

    expect(conversation.messages).toEqual([
      { role: 'user', content: 'hi' },
      { role: 'user', content: 'first' },
      { role: 'system', content: 'second' },
    ]);
  });

  it('sends a system message followed by a user turn as a user turn', () => {
    const conversation = toAnthropicConversation(
      [
        { role: 'user', content: 'hi' },
        { role: 'system', content: 'note' },
        { role: 'user', content: 'again' },
      ],
      { hasTools: false },
    );

    expect(conversation.messages).toEqual([
      { role: 'user', content: 'hi' },
      { role: 'user', content: 'note' },
      { role: 'user', content: 'again' },
    ]);
  });

  it('builds the recipe labeller retry shape', () => {
    const conversation = toAnthropicConversation(
      [
        { role: 'system', content: 'Label each line.' },
        { role: 'user', content: '1: Pancakes' },
        { role: 'assistant', content: '{"labels":[]}', toolCalls: [] },
        { role: 'system', content: 'Rejected: no labels. Answer again with valid line numbers.' },
      ],
      { hasTools: false },
    );

    expect(conversation.messages).toEqual([
      { role: 'user', content: '1: Pancakes' },
      { role: 'assistant', content: '{"labels":[]}' },
      { role: 'user', content: 'Rejected: no labels. Answer again with valid line numbers.' },
    ]);
  });

  it('keeps the finalize message a system message and sends both rejections as user turns', () => {
    const conversation = toAnthropicConversation(
      [
        { role: 'user', content: 'what time is it in two places?' },
        {
          role: 'assistant',
          content: '',
          toolCalls: [
            { name: 'current_time', arguments: { zone: 'a' } },
            { name: 'current_time', arguments: { zone: 'b' } },
          ],
        },
        { role: 'tool', toolName: 'current_time', content: '09:00' },
        { role: 'tool', toolName: 'current_time', content: '10:00' },
        { role: 'system', content: 'Finalize.' },
        { role: 'assistant', content: 'not json', toolCalls: [] },
        { role: 'system', content: 'Rejection one.' },
        { role: 'assistant', content: 'still not json', toolCalls: [] },
        { role: 'system', content: 'Rejection two.' },
      ],
      { hasTools: false },
    );

    const roles = conversation.messages.map((message) => message.role);
    expect(roles).toEqual(['user', 'assistant', 'user', 'system', 'assistant', 'user', 'assistant', 'user']);
    expect(conversation.messages[3]).toEqual({ role: 'system', content: 'Finalize.' });
    expect(conversation.messages[5]).toEqual({ role: 'user', content: 'Rejection one.' });
    expect(conversation.messages[7]).toEqual({ role: 'user', content: 'Rejection two.' });
    expect(conversation.messages[conversation.messages.length - 1].role).toBe('user');
  });

  it('throws when nothing is left to send', () => {
    expect(() => toAnthropicConversation([{ role: 'system', content: 'Rules.' }], { hasTools: false })).toThrow(
      /no turns to send/,
    );
  });

  it('throws when only assistant turns follow the system prompt', () => {
    expect(() =>
      toAnthropicConversation(
        [
          { role: 'system', content: 'Rules.' },
          { role: 'assistant', content: 'Hello.', toolCalls: [] },
        ],
        { hasTools: false },
      ),
    ).toThrow(/no turns to send/);
  });

  it('throws when the conversation would end on an assistant turn', () => {
    expect(() =>
      toAnthropicConversation(
        [
          { role: 'user', content: 'hi' },
          { role: 'assistant', content: 'Hello.', toolCalls: [] },
        ],
        { hasTools: false },
      ),
    ).toThrow(/ends on an assistant turn/);
  });
});
