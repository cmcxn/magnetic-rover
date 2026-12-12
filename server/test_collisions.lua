package.path = './?.lua;' .. package.path
local G = require('game')
local function setup(reverse)
  local g = G.new()
  local a = g:join('a', 'A', '#38bdf8')
  local b = g:join('b', 'B', '#fb7185')
  g:start()
  g.batteries = {}
  g.nextrefill = 1e9
  a.angle = 0
  b.angle = 0
  a.x = -60
  a.y = 0
  b.x = 60
  b.y = 0
  a.cargo = 20
  b.cargo = 20
  if reverse then
    g.players = { b, a }
  end
  return g, a, b
end
local g, a, b = setup()
g:input(a, { x = 1, y = 0 })
g:step(0.05)
assert(
  b.cargo == 20 and a.cargo == 20 and #g.batteries == 0,
  'ordinary moving impact never drops cargo'
)
assert(a.stun > 0 and b.stun > 0, 'ordinary both stun')
for _, example in ipairs({ { 0, 0 }, { 1, 1 }, { 7, 4 }, { 20, 10 } }) do
  local g, a, b = setup()
  local cargo, expectedDrop = example[1], example[2]
  b.cargo = cargo
  b.score = 12
  g:input(a, { x = 1, y = 0, boost = true })
  g:step(0.05)
  assert(
    b.cargo == cargo - expectedDrop and #g.batteries == expectedDrop,
    'boost drops half, rounded up'
  )
  assert(b.score == 12, 'banked batteries cannot be lost on impact')
end
local g, a, b = setup()
b.cargo = 1
g:input(a, { x = 1, y = 0 })
g:step(0.05)
assert(b.cargo == 1, 'small cargo preserved on ordinary collision')
local g, a, b = setup()
g:input(a, { x = 0, y = 0, boost = true })
g:step(0.05)
assert(
  b.cargo == 10 and a.cooldown > 0 and a.stun == 0 and a.boost == 0,
  'idle boost attacks and consumes dash into recoil'
)
local g, a, b = setup()
g:input(a, { x = -1, y = 0, boost = true })
g:step(0.05)
assert(b.cargo == 20, 'separating boosted car cannot attack')
local g, a, b = setup()
g:input(a, { x = 1, y = 0 })
g:input(b, { x = 1, y = 0 })
g:step(0.05)
assert(
  a.cargo == 20 and b.cargo == 20 and a.hitSeq == 0 and b.hitSeq == 0,
  'equal speed following is not an impact'
)
for _, reverse in ipairs({ false, true }) do
  local g, a, b = setup(reverse)
  g:input(a, { x = 1, y = 0, boost = true })
  g:input(b, { x = -1, y = 0, boost = true })
  g:step(0.05)
  assert(a.cargo == 10 and b.cargo == 10, 'head-on impacts simultaneous and join-order independent')
  local g, a, b = setup(reverse)
  a.x = -390
  a.y = -220
  b.x = -270
  b.y = -220
  g:input(a, { x = 1, y = 0, boost = true })
  g:step(0.05)
  assert(
    a.score + a.cargo == 20 and b.score + b.cargo == 20 and #g.batteries == 0,
    'safe zone protects cargo of either participant'
  )
end
local function touching(g, a, b)
  a.x = -60
  b.x = 60
  a.y = 0
  b.y = 0
  a.kx = 0
  a.ky = 0
  b.kx = 0
  b.ky = 0
end
local g, a, b = setup()
g:input(a, { x = 1, y = 0, boost = true })
g:step(0.05)
assert(b.cargo == 10)
for i = 1, 35 do
  touching(g, a, b)
  a.boost = 0.2
  a.bx = 1
  a.by = 0
  a.ix = 1
  a.last = g.time
  g:step(0.05)
  g.batteries = {}
end
assert(b.cargo == 10, 'continuous contact cannot farm cargo after protection expires')
a.x = -250
b.x = 60
a.kx = 0
b.kx = 0
a.boost = 0
g:input(a, { x = 0, y = 0 })
g:step(0.05)
touching(g, a, b)
a.energy = 1
a.boostHeld = false
a.boost = 0.2
a.bx = 1
a.by = 0
g:input(a, { x = 1, y = 0, boost = true })
g:step(0.05)
assert(b.cargo == 5, 'genuine separated fresh boost can hit again')
local g, a, b = setup()
g:input(a, { x = 1, y = 0, boost = true })
g:step(0.05)
a.x = -250
b.x = 60
a.kx = 0
b.kx = 0
g:input(a, { x = 0, y = 0 })
g:step(0.05)
touching(g, a, b)
a.energy = 1
a.boostHeld = false
a.boost = 0.2
a.bx = 1
a.by = 0
g:input(a, { x = 1, y = 0, boost = true })
g:step(0.05)
assert(b.cargo == 10, 'separated return during protection does not lose cargo')
for i = 1, 35 do
  touching(g, a, b)
  a.boost = 0.2
  a.bx = 1
  a.by = 0
  a.ix = 1
  a.last = g.time
  g:step(0.05)
  g.batteries = {}
end
assert(b.cargo == 10, 'protected recontact consumes episode until another separation')
print(
  'PASS collision regressions: normal no-loss, boost amounts, separating/following, safe zones, simultaneous fairness, contact hysteresis and immunity'
)
