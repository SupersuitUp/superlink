// Rule 7: shutting a link shuts every link passed on below it, at any depth.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { shutWithDescendants, isChainShut } from '../src/shut.mjs';

const links = [
  { rid: 'a', parent: null }, { rid: 'b', parent: 'a' }, { rid: 'c', parent: 'b' },
  { rid: 'd', parent: 'a' }, { rid: 'x', parent: null }, { rid: 'y', parent: 'x' },
];

test('shutting a root lists it and every link below it, and nothing else', () => {
  assert.deepEqual(shutWithDescendants('a', links).sort(), ['a', 'b', 'c', 'd']);
  assert.deepEqual(shutWithDescendants('b', links).sort(), ['b', 'c']);
  assert.deepEqual(shutWithDescendants('y', links), ['y']);
});

test('a loop in the forward records ends the walk instead of hanging', () => {
  assert.deepEqual(shutWithDescendants('p', [{ rid: 'p', parent: 'q' }, { rid: 'q', parent: 'p' }]).sort(), ['p', 'q']);
});

test('a parents map works the same as a list of links', () => {
  assert.deepEqual(shutWithDescendants('a', { b: 'a', c: 'b' }).sort(), ['a', 'b', 'c']);
});

test('isChainShut: the link, or any link up its chain, on the shut list', () => {
  const parents = { b: 'a', c: 'b' };
  assert.equal(isChainShut('c', 'b', ['a'], parents), true);
  assert.equal(isChainShut('c', 'b', [], parents), false);
  assert.equal(isChainShut('a', null, ['b'], parents), false);
});
