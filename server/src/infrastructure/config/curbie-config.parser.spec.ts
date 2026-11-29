import { parseConfig } from './curbie-config.parser';
import { InvalidConfigurationError } from './errors/invalid-configuration.error';

const API_KEY = { ANTHROPIC_API_KEY: 'k' };
const DEFAULTS = { skillsDirectory: '/repo/skills', ocrBinaryPath: '/repo/ocr/bin/curbie-ocr' };

describe('parseConfig', () => {
  it('requires CURBIE_DATA_DIR', () => {
    expect(() => parseConfig({}, DEFAULTS)).toThrow(InvalidConfigurationError);
    expect(() => parseConfig({}, DEFAULTS)).toThrow(/CURBIE_DATA_DIR/);
  });

  it('applies defaults for everything optional', () => {
    expect(parseConfig({ CURBIE_DATA_DIR: '/Volumes/Curbie/data', ...API_KEY }, DEFAULTS)).toEqual({
      dataDirectory: '/Volumes/Curbie/data',
      skillsDirectory: '/repo/skills',
      ollamaBaseUrl: 'http://127.0.0.1:11434',
      modelProvider: 'anthropic',
      anthropicApiKey: 'k',
      modelName: 'claude-haiku-5-5',
      httpHost: '127.0.0.1',
      httpPort: 3000,
      historyMessageLimit: 10,
      maxToolRounds: 4,
      ocrBinaryPath: '/repo/ocr/bin/curbie-ocr',
    });
  });

  it('reads overrides and strips trailing slashes from the Ollama URL', () => {
    const config = parseConfig(
      {
        CURBIE_DATA_DIR: '/data',
        CURBIE_MODEL_PROVIDER: 'ollama',
        CURBIE_SKILLS_DIR: '/elsewhere/skills',
        OLLAMA_BASE_URL: 'http://127.0.0.1:9999/',
        CURBIE_MODEL: 'qwen2.5:7b',
        CURBIE_HTTP_HOST: 'localhost',
        CURBIE_HTTP_PORT: '8080',
        CURBIE_HISTORY_MESSAGE_LIMIT: '0',
        CURBIE_MAX_TOOL_ROUNDS: '2',
      },
      DEFAULTS,
    );
    expect(config.skillsDirectory).toBe('/elsewhere/skills');
    expect(config.ollamaBaseUrl).toBe('http://127.0.0.1:9999');
    expect(config.modelName).toBe('qwen2.5:7b');
    expect(config.httpHost).toBe('localhost');
    expect(config.httpPort).toBe(8080);
    expect(config.historyMessageLimit).toBe(0);
    expect(config.maxToolRounds).toBe(2);
  });

  it('ocrBinaryPath defaults and can be overridden by CURBIE_OCR_BINARY', () => {
    expect(parseConfig({ CURBIE_DATA_DIR: '/data', ...API_KEY }, DEFAULTS).ocrBinaryPath).toBe('/repo/ocr/bin/curbie-ocr');
    expect(parseConfig({ CURBIE_DATA_DIR: '/data', ...API_KEY, CURBIE_OCR_BINARY: '/opt/curbie-ocr' }, DEFAULTS).ocrBinaryPath).toBe(
      '/opt/curbie-ocr',
    );
  });

  it.each(['0.0.0.0', '192.168.1.20', '::', '::1', 'localhost', '127.0.0.1'])('accepts %s as the HTTP host', (host) => {
    expect(parseConfig({ CURBIE_DATA_DIR: '/data', ...API_KEY, CURBIE_HTTP_HOST: host }, DEFAULTS).httpHost).toBe(host);
  });

  it.each(['curbie.local', 'example.com', '192.168.1', 'http://0.0.0.0'])('rejects %s as the HTTP host', (host) => {
    expect(() => parseConfig({ CURBIE_DATA_DIR: '/data', ...API_KEY, CURBIE_HTTP_HOST: host }, DEFAULTS)).toThrow(
      /CURBIE_HTTP_HOST must be an IP address \(such as 0\.0\.0\.0 for the home network\) or localhost/,
    );
  });

  it('still defaults to loopback so LAN access is opt-in', () => {
    expect(parseConfig({ CURBIE_DATA_DIR: '/data', ...API_KEY }, DEFAULTS).httpHost).toBe('127.0.0.1');
  });

  it.each([['abc'], ['0'], ['70000'], ['-1'], ['3.5']])('rejects invalid port %s', (port) => {
    expect(() => parseConfig({ CURBIE_DATA_DIR: '/data', ...API_KEY, CURBIE_HTTP_PORT: port }, DEFAULTS)).toThrow(
      /CURBIE_HTTP_PORT/,
    );
  });

  it('rejects out-of-range tool rounds', () => {
    expect(() => parseConfig({ CURBIE_DATA_DIR: '/data', ...API_KEY, CURBIE_MAX_TOOL_ROUNDS: '0' }, DEFAULTS)).toThrow(
      /CURBIE_MAX_TOOL_ROUNDS/,
    );
  });

  it('defaults to the anthropic provider with claude-haiku-5-5', () => {
    const config = parseConfig({ CURBIE_DATA_DIR: '/data', ANTHROPIC_API_KEY: 'k' }, DEFAULTS);
    expect(config.modelProvider).toBe('anthropic');
    expect(config.modelName).toBe('claude-haiku-5-5');
    expect(config.anthropicApiKey).toBe('k');
  });

  it.each([[undefined], [''], ['   ']])('refuses anthropic without ANTHROPIC_API_KEY (%j)', (key) => {
    const environment = { CURBIE_DATA_DIR: '/data', ...(key === undefined ? {} : { ANTHROPIC_API_KEY: key }) };
    expect(() => parseConfig(environment, DEFAULTS)).toThrow(InvalidConfigurationError);
    expect(() => parseConfig(environment, DEFAULTS)).toThrow(/ANTHROPIC_API_KEY/);
  });

  it('refuses an unknown provider', () => {
    const environment = { CURBIE_DATA_DIR: '/data', CURBIE_MODEL_PROVIDER: 'openai' };
    expect(() => parseConfig(environment, DEFAULTS)).toThrow(InvalidConfigurationError);
    expect(() => parseConfig(environment, DEFAULTS)).toThrow(/anthropic.*ollama/);
  });

  it('refuses a CURBIE_MODEL outside the Claude list in anthropic mode', () => {
    const environment = { CURBIE_DATA_DIR: '/data', ...API_KEY, CURBIE_MODEL: 'qwen3:4b-instruct' };
    expect(() => parseConfig(environment, DEFAULTS)).toThrow(InvalidConfigurationError);
    expect(() => parseConfig(environment, DEFAULTS)).toThrow(/CURBIE_MODEL/);
  });

  it('refuses a Claude CURBIE_MODEL in ollama mode', () => {
    const environment = { CURBIE_DATA_DIR: '/data', CURBIE_MODEL_PROVIDER: 'ollama', CURBIE_MODEL: 'claude-haiku-5-5' };
    expect(() => parseConfig(environment, DEFAULTS)).toThrow(InvalidConfigurationError);
    expect(() => parseConfig(environment, DEFAULTS)).toThrow(/CURBIE_MODEL/);
  });

  it('uses qwen3:4b-instruct and needs no key in ollama mode', () => {
    const config = parseConfig({ CURBIE_DATA_DIR: '/data', CURBIE_MODEL_PROVIDER: 'ollama' }, DEFAULTS);
    expect(config.modelProvider).toBe('ollama');
    expect(config.modelName).toBe('qwen3:4b-instruct');
    expect(config.anthropicApiKey).toBeUndefined();
  });

  it('refuses ANTHROPIC_CUSTOM_HEADERS in anthropic mode because the SDK would add them to every request', () => {
    const environment = { CURBIE_DATA_DIR: '/data', ANTHROPIC_API_KEY: 'k', ANTHROPIC_CUSTOM_HEADERS: 'X-Extra: 1' };
    expect(() => parseConfig(environment, DEFAULTS)).toThrow(/ANTHROPIC_CUSTOM_HEADERS/);
  });

  it('ignores a blank ANTHROPIC_CUSTOM_HEADERS', () => {
    const environment = { CURBIE_DATA_DIR: '/data', ANTHROPIC_API_KEY: 'k', ANTHROPIC_CUSTOM_HEADERS: '  ' };
    expect(() => parseConfig(environment, DEFAULTS)).not.toThrow();
  });

  it('allows ANTHROPIC_CUSTOM_HEADERS in ollama mode, where the SDK is never built', () => {
    const environment = { CURBIE_DATA_DIR: '/data', CURBIE_MODEL_PROVIDER: 'ollama', ANTHROPIC_CUSTOM_HEADERS: 'X-Extra: 1' };
    expect(() => parseConfig(environment, DEFAULTS)).not.toThrow();
  });

  it('never puts the key in an error message', () => {
    const environment = { CURBIE_DATA_DIR: '/data', ANTHROPIC_API_KEY: 'sk-secret', CURBIE_MODEL: 'bad-model' };
    expect(() => parseConfig(environment, DEFAULTS)).toThrow(InvalidConfigurationError);
    expect(() => parseConfig(environment, DEFAULTS)).not.toThrow(/sk-secret/);
  });
});
