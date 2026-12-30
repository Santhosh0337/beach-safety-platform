import {expect,it} from 'vitest';
import {resolvePanel,workspaces} from '../src/tourist/workspaces';
import {formatDateTime} from '../src/tourist/format';

it('starts with the most relevant task for each account',()=>{
  expect(resolvePanel('tourist','')).toBe('conditions');
  expect(resolvePanel('fisherman','')).toBe('exercises');
  expect(workspaces.fisherman.links[0][1]).toContain('return');
  expect(workspaces.lifeguard.links[0][1]).toBe('Assigned cases');
  expect(workspaces.authority.links[0][1]).toBe('Manage incidents');
});
it('resolves links only for panels included in that role',()=>{
  for(const [role,workspace] of Object.entries(workspaces)) {
    const keys=workspace.links.map(([key])=>key);
    expect(new Set(keys).size).toBe(keys.length);
    for(const key of keys) expect(resolvePanel(role as keyof typeof workspaces,'#'+key)).toBe(key);
  }
  expect(resolvePanel('lifeguard','#create')).toBe('exercises');
  expect(resolvePanel('tourist','#alerts')).toBe('conditions');
  expect(resolvePanel('fisherman','#overview')).toBe('conditions');
});
it('uses IST even for a browser outside India',()=>{
  expect(formatDateTime('2026-12-30T19:00:00Z')).toMatch(/31 Dec 2026.*IST/);
  expect(formatDateTime('bad')).toBe('Not available');
});
