import assert from 'node:assert/strict';
import { test } from 'node:test';
import { DESTINATIONS } from '../../content/destinations';
import { typeForDestination } from '../../content/tripTypes';

const byName = (name: string) => {
  const d = DESTINATIONS.find(x => x.name === name);
  assert.ok(d, name);
  return typeForDestination(d!);
};

test('a destination suggests its type of journey from its main character', () => {
  assert.equal(byName('Goa'), 'beach');
  assert.equal(byName('Andaman Islands'), 'beach');
  assert.equal(byName('Kedarkantha'), 'trek');
  assert.equal(byName('Everest Base Camp'), 'trek', 'a trek abroad is still a trek');
  assert.equal(byName('Spiti Valley'), 'road');
  assert.equal(byName('Rishikesh'), 'pilgrimage');
  assert.equal(byName('Jaipur'), 'city');
  assert.equal(byName('Jim Corbett'), 'wildlife');
  assert.equal(byName('Bali'), 'beach');
  assert.equal(byName('Kathmandu Valley'), 'international');
  // A hill town doesn't say clearly: the type stays as it is.
  assert.equal(byName('Munnar'), null);
});
