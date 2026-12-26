import { renderToStaticMarkup } from 'react-dom/server';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { getBeach } from '../../../shared/geo/beaches';
import { HazardRegistryPanel } from './HazardRegistryPanel';
const { useResource } = vi.hoisted(() => ({ useResource: vi.fn() }));
vi.mock('../../tourist/useResource', () => ({ useResource }));
vi.mock('@clerk/react', () => ({ useAuth: () => ({ getToken: vi.fn() }) }));
const beach = getBeach('marina-chennai')!;
describe('private registry UI', () => {
  beforeEach(() => vi.clearAllMocks());
  it('does not mount the data hook outside assigned region or in demo', () => {
    expect(renderToStaticMarkup(<HazardRegistryPanel beach={beach} allowed={false} simulated={false} />)).toContain('Outside your assigned region');
    expect(renderToStaticMarkup(<HazardRegistryPanel beach={beach} allowed simulated />)).toContain('Registry paused');
    expect(useResource).not.toHaveBeenCalled();
  });
  it('shows an explicit empty registry without a safety claim', () => {
    useResource.mockReturnValue({ state: { kind: 'ok', data: { hazards: [], truncated: false, asOf: new Date().toISOString() } }, reload: vi.fn() });
    const html = renderToStaticMarkup(<HazardRegistryPanel beach={beach} allowed simulated={false} />);
    expect(html).toContain('No hazard records');
    expect(html).toContain('does not mean a beach is safe');
    expect(html).toContain('New hazard');
  });
  it('renders backend errors as unavailable, not empty', () => {
    useResource.mockReturnValue({ state: { kind: 'error', message: 'Forbidden' }, reload: vi.fn() });
    const html = renderToStaticMarkup(<HazardRegistryPanel beach={beach} allowed simulated={false} />);
    expect(html).toContain('Registry unavailable');
    expect(html).not.toContain('No hazard records');
  });
});

describe('Operations registers', () => {
  it.each(['incident','advisory'] as const)('scopes %s requests and pauses demo access', kind => {
    useResource.mockClear();
    renderToStaticMarkup(<HazardRegistryPanel kind={kind} beach={beach} allowed simulated />);
    renderToStaticMarkup(<HazardRegistryPanel kind={kind} beach={beach} allowed={false} simulated={false} />);
    expect(useResource).not.toHaveBeenCalled();
    useResource.mockReturnValue({ state: { kind: 'ok', data: { hazards: [], truncated: false, asOf: new Date().toISOString() } }, reload: vi.fn() });
    const html = renderToStaticMarkup(<HazardRegistryPanel kind={kind} beach={beach} allowed simulated={false} />);
    expect(useResource).toHaveBeenCalledWith('/api/registries?kind='+kind+'&beachId=marina-chennai', true);
    expect(html).toContain('New '+kind);
  });
});
