import { EVAL_SECRET_MIN, isEvalAuthorized, pickEvalModel, usageFrom } from '../functions/ai-coach/logic';

const SECRET = 'x'.repeat(EVAL_SECRET_MIN) + 'research';

describe('research mode access', () => {
  it('accepts only the exact secret', () => {
    expect(isEvalAuthorized(SECRET, SECRET)).toBe(true);
    expect(isEvalAuthorized(SECRET + 'a', SECRET)).toBe(false);
    expect(isEvalAuthorized(SECRET.slice(0, -1), SECRET)).toBe(false);
    expect(isEvalAuthorized('', SECRET)).toBe(false);
    expect(isEvalAuthorized(null, SECRET)).toBe(false);
  });

  it('is off when the secret is missing or too short', () => {
    expect(isEvalAuthorized('', '')).toBe(false);
    expect(isEvalAuthorized('short', 'short')).toBe(false);
  });

  it('allows only listed models', () => {
    expect(pickEvalModel('gemini-3.5-flash')).toBe('gemini-3.5-flash');
    expect(pickEvalModel('gemini-3.5-flash-lite')).toBe('gemini-3.5-flash-lite');
    expect(pickEvalModel('gemini-ultra-expensive')).toBeNull();
    expect(pickEvalModel(undefined)).toBeNull();
  });

  it('reads token counts and ignores junk', () => {
    expect(usageFrom({ usageMetadata: { promptTokenCount: 10, candidatesTokenCount: 5, totalTokenCount: 15 } })).toEqual({
      prompt: 10,
      output: 5,
      thoughts: 0,
      total: 15,
    });
    expect(usageFrom({ usageMetadata: { promptTokenCount: 'x' } })).toEqual({ prompt: 0, output: 0, thoughts: 0, total: 0 });
    expect(usageFrom(null).total).toBe(0);
  });
});
