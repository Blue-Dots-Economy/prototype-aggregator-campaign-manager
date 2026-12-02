import { beforeEach, describe, expect, it, vi } from 'vitest';
import { SignJWT } from 'jose';
const mocks = vi.hoisted(() => ({ scope: vi.fn(), cookie: vi.fn() }));
vi.mock('./blue-dots-auth.server', () => ({ blueDotsScope: mocks.scope, blueDotsClient: vi.fn() }));
vi.mock('@tanstack/react-start/server', () => ({ getCookie: mocks.cookie }));
import { requireV2Pilot } from './bluedots-v2.server';
const secret = 'pilot-test-only-signing-secret';
beforeEach(() => { vi.stubEnv('BD_SESSION_SECRET', secret); mocks.scope.mockReset().mockResolvedValue({ instance: 'UP' }); mocks.cookie.mockReset(); });
async function token(email: string) { return new SignJWT({ email }).setProtectedHeader({ alg: 'HS256' }).setExpirationTime('1h').sign(new TextEncoder().encode(secret)); }
describe('pilot-only district authorization', () => {
  it('accepts the signed pilot identity after registry scope validation', async () => {
    mocks.cookie.mockReturnValue(await token('gaurav.khandelwal@ekstepplus.org'));
    expect(await requireV2Pilot('UP')).toBe('UP');
    expect(mocks.scope).toHaveBeenCalledWith({ instance: 'UP' });
  });
  it('rejects a signed non-pilot identity', async () => {
    mocks.cookie.mockReturnValue(await token('ekstep@bluedots.com'));
    await expect(requireV2Pilot('UP')).rejects.toThrow('Unauthorized');
  });
  it('rejects pilot identities outside district-level registry scope', async () => {
    mocks.cookie.mockReturnValue(await token('gaurav.khandelwal@ekstepplus.org'));
    mocks.scope.mockResolvedValue({ instance: 'UP', coordinatorId: 'coordinator' });
    await expect(requireV2Pilot('UP')).rejects.toThrow('Unauthorized');
  });
  it('rejects missing credentials and inactive or absent registry accounts', async () => {
    await expect(requireV2Pilot('UP')).rejects.toThrow('Unauthorized');
    mocks.scope.mockRejectedValue(new Error('Unauthorized'));
    mocks.cookie.mockReturnValue(await token('gaurav.khandelwal@ekstepplus.org'));
    await expect(requireV2Pilot('UP')).rejects.toThrow('Unauthorized');
  });
});
