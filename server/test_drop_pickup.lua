package.path = './?.lua;' .. package.path
local G = require('game')
local c = require('game_config')
local function setup()
  local g = G.new()
  local p = g:join(1, 'Collector', '#38bdf8')
  local other = g:join(2, 'Other', '#fb7185')
  g:start()
  g.batteries = {}
  g.nextrefill = 1e9
  p.x = 0
  p.y = 0
  other.x = -200
  other.y = -200
  return g, p, other
end
local function drop(g, x, y, unlock)
  local b = assert(g:addbattery(x, y, unlock or 0, 'drop'))
  b.z = 0
  b.vz = 0
  b.vx = 0
  b.vy = 0
  return b
end
-- Reproduce an unlocked dropped unit being pushed just beyond pickup reach.
local g, p = setup()
drop(g, c.collisionRadius + 5, 0)
g:step(0.05)
assert(
  p.cargo == 1 and #g.batteries == 0,
  'contact with settled drop must collect at scale ' .. c.vehicleScale
)
-- Loot outside the contracted supply circle is still collectible at the wall.
local g, p = setup()
local theta = math.pi / 4
local distance = c.arenaRadius - c.collisionRadius - 11
p.x = math.cos(theta) * distance
p.y = math.sin(theta) * distance
drop(g, math.cos(theta) * (c.arenaRadius - 11), math.sin(theta) * (c.arenaRadius - 11))
g.remaining = 20
g:step(0.05)
assert(p.cargo == 1, 'wall-side drop outside supply circle remains collectible')
-- Locked/airborne loot and full cars must not bypass pickup rules.
local g, p = setup()
drop(g, c.collisionRadius + 5, 0, g.time + 1)
g:step(0.05)
assert(p.cargo == 0 and #g.batteries == 1)
local g, p = setup()
local b = drop(g, c.collisionRadius + 5, 0)
b.z = 50
g:step(0.05)
assert(p.cargo == 0 and #g.batteries == 1)
local g, p = setup()
p.cargo = 20
drop(g, c.collisionRadius + 5, 0)
g:step(0.05)
assert(p.cargo == 20 and #g.batteries == 1)
-- Full cars displace grounded batteries sideways while moving, without collecting them.
for _, side in ipairs({ -1, 1 }) do
  local g, p, other = setup()
  p.cargo = 20
  local y = side * 8
  local b = assert(g:addbattery(c.pickupRadius - 4, y))
  g:step(0.05)
  assert(b.y == y and not b.z, 'idle full car does not launch a battery')
  g:input(p, { x = -1, y = 0 })
  g:step(0.05)
  assert(b.y == y and not b.z, 'moving away does not launch a battery')
  g:input(p, { x = 1, y = 0 })
  for _ = 1, 3 do
    g:step(0.05)
    if b.z then
      break
    end
  end
  assert((b.y - y) * side > 8 and b.z > 1, 'moving full car pushes battery aside')
  assert(p.cargo == 20 and p.pickupSeq == 0 and p.score == 0)
  local visible = g:snapshot().batteries[1]
  assert(visible.id == b.id and visible.source == 'natural' and visible.z > 1)
  other.x, other.y = b.x, b.y + side * (2 * c.collisionRadius + 1)
  g:input(p, { x = 0, y = 0 })
  local pushedY = b.y
  for _ = 1, 25 do
    g:step(0.05)
  end
  assert((b.y - pushedY) * side > 0 and (b.z or 0) == 0, 'battery moves and settles')
  assert(#g.batteries == 1 and g.batteries[1] == b)
  other.x, other.y = b.x, b.y
  g:step(0.05)
  assert(other.cargo == 1 and other.pickupSeq == 1 and #g.batteries == 0)
end
-- A full car can shove toward a boundary without losing the battery into it.
local g, p = setup()
local station = g.stations[1]
local serviceRadius = station.serviceRadius or station.r
p.x, p.y, p.cargo = station.x - c.pickupRadius / 2, station.y + serviceRadius + 24, 20
local b = assert(g:addbattery(station.x, station.y + serviceRadius + 4))
g:input(p, { x = 1, y = 0 })
g:step(0.05)
assert(b.z > 1 and p.cargo == 20 and p.score == 0)
for _ = 1, 8 do
  g:step(0.05)
  assert((b.x - station.x) ^ 2 + (b.y - station.y) ^ 2 >= serviceRadius ^ 2)
end
local g, p = setup()
p.x, p.y, p.cargo = c.arenaRadius - c.collisionRadius - 2, -4, 20
local b = assert(g:addbattery(c.arenaRadius - c.droppedBatteryRadius - 1, 6))
g:input(p, { x = 0, y = 1 })
g:step(0.05)
assert(b.z > 1 and p.cargo == 20)
for _ = 1, 8 do
  g:step(0.05)
  assert(b.x ^ 2 + b.y ^ 2 <= (c.arenaRadius - c.droppedBatteryRadius) ^ 2 + 1e-6)
end
-- Real AI steering must finish the chase, including beyond the last supply ring.
local g, p = setup()
p.isBot = true
p.x = c.arenaRadius * 0.7
p.y = 0
drop(g, p.x + c.collisionRadius + 20, 0)
g.remaining = 20
for i = 1, 100 do
  g:step(0.05)
  if p.pickupSeq > 0 then
    break
  end
end
assert(p.pickupSeq == 1, 'AI must collect the chased dropped unit')
print(
  'PASS battery motion: scaled contact, wall, supply ring, locks, height, full-car shove, AI',
  c.vehicleScale
)
