// @vitest-environment jsdom
import { it, expect, vi } from 'vitest';
import { defaults, type Design } from '../keychain/src/model';

const { build, fit }=vi.hoisted(()=>({build:vi.fn(),fit:vi.fn()}));
vi.mock('../keychain/src/engine',()=>({Engine:class {build=build;}}));
vi.mock('../shared/viewer',()=>({Viewer:class {show=vi.fn();fit=fit;}}));

it('returns from drawing mode to text and starts a recoverable new design',async()=>{
  vi.useFakeTimers();
  build.mockResolvedValue({size:[40,25,3.4],components:1,volume:1000,warnings:[]});
  document.body.innerHTML='<div id="app"></div>';
  localStorage.setItem('anvil-keychains','[]');
  await import('../keychain/src/main');
  const click=(selector:string)=>document.querySelector<HTMLButtonElement>(selector)!.click();
  const toggle=(key:string)=>{const el=document.querySelector<HTMLInputElement>(`[data-toggle="${key}"]`)!;el.checked=true;el.dispatchEvent(new Event('change',{bubbles:true}));};
  const latest=async()=>{await vi.advanceTimersByTimeAsync(200);return build.mock.lastCall![0] as Design;};
  await latest();
  click('[data-tab="logo"]');click('[data-key="charm"][data-value="star"]');toggle('charmOnly');
  expect((await latest()).charmOnly).toBe(true);
  click('[data-tab="text"]');
  const name=document.querySelector<HTMLTextAreaElement>('#name')!;
  name.value='MARINA';name.dispatchEvent(new Event('input',{bubbles:true}));
  expect(await latest()).toMatchObject({text:'MARINA',charmOnly:false,charm:'none'});
  // Removing a drawing must also leave the geometry in text mode.
  click('[data-tab="logo"]');toggle('charmOnly');click('[data-key="charm"][data-value="none"]');
  expect(await latest()).toMatchObject({charmOnly:false,charm:'none'});
  click('[data-key="charm"][data-value="star"]');toggle('charmOnly');
  const previous=await latest();
  click('[data-action="new"]');
  expect(await latest()).toEqual(defaults);
  expect(document.querySelector('[data-tab="text"]')?.getAttribute('aria-pressed')).toBe('true');
  expect(document.activeElement?.id).toBe('name');expect(fit).toHaveBeenCalled();
  expect(localStorage.getItem('anvil-keychains')).toBe('[]');
  click('[data-action="undo"]');expect(await latest()).toEqual(previous);
  click('[data-action="redo"]');expect(await latest()).toEqual(defaults);
  click('[data-tab="base"]');
  click('[data-key="manufacturing"][data-value="kit"]');
  click('[data-toggle="kitShoulder"]');
  expect((await latest()).kitShoulder).toBe(false);
  click('[data-toggle="kitShoulder"]');
  expect((await latest()).kitShoulder).toBe(true);
  vi.useRealTimers();
});
