package.path = './?.lua;' .. package.path
local G = require('game')
local function boostFixture()
  local game = G.new()
  local driver = game:join(1, 'One', '#38bdf8')
  local other = game:join(2, 'Two', '#fb7185')
  game:start()
  -- Give the driver a clear lane so random spawns cannot stun it during a charge check.
  driver.x, driver.y, driver.angle = 0, 0, 0
  other.x, other.y = -200, 0
  game.batteries = {}
  return game, driver
end
local g, p = boostFixture()
g:input(p, { x = 1, y = 0, boost = true })
g:step(0.08)
assert(p.energy > 0 and p.energy < 1)
local retained = p.energy
g:input(p, { x = 1, y = 0, boost = false })
assert(p.boost == 0)
g:step(0.1)
assert(p.energy > retained, 'release recharges remaining energy')
g:input(p, { x = 1, y = 0, boost = true })
assert(p.boost > 0, 'partial charge can be reused')
print('hold, release, recharge and partial reuse passed')
local h, a = boostFixture()
for i = 1, 30 do
  h:input(a, { x = 0, y = 0, boost = true })
  h:step(0.05)
end
assert(a.energy < 1e-8 and a.boost == 0, 'empty held boost must not auto recharge')
h:input(a, { x = 0, y = 0, boost = false })
h:step(0.2)
assert(a.energy > 0 and a.energy < 1)
assert(h:snapshot().players[1].energy == a.energy)
