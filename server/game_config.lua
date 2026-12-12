-- Shared server-owned round and natural-resource pacing.
-- Read once at service startup; reject non-finite and unsupported values.
local baseSpeed = tonumber(os.getenv('ROVER_BASE_SPEED'))
if not baseSpeed or baseSpeed ~= baseSpeed or baseSpeed < 1 or baseSpeed > 480 then
  baseSpeed = 360
end
local function setting(key, default, min, max)
  local v = tonumber(os.getenv(key))
  if not v or v ~= v or v < min or v > max then
    return default
  end
  return v
end
local scale = setting('ROVER_VEHICLE_SCALE', 0.8, 0.25, 1.5)
local multiplier = setting('ROVER_BOOST_MULTIPLIER', 1.5, 1, 10)
local cooldown = setting('ROVER_BOOST_COOLDOWN', 3, 0.1, 60)
local duration = setting('ROVER_BOOST_DURATION', 1.3, 0.01, 10)
local mapScale = setting('ROVER_MAP_SCALE', 2, 1, 4)
local supplySpeed = setting('ROVER_SUPPLY_SPEED', 2, 0.25, 10)
local function density(n)
  return math.floor(n * mapScale * mapScale + 0.5)
end
return {
  mapScale = mapScale,
  arenaRadius = 500 * mapScale,
  supplySpeed = supplySpeed,
  baseSpeed = baseSpeed,
  vehicleScale = scale,
  boostMultiplier = multiplier,
  boostCooldown = cooldown,
  boostDuration = duration,
  boostRamp = setting('ROVER_BOOST_RAMP', duration / 2, 0, 10),
  boostRecovery = setting('ROVER_BOOST_RECOVERY', 0.7, 0, 3),
  boostTopFactor = setting('ROVER_BOOST_TOP_FACTOR', 1.5, 1, 3),
  matchDuration = 100,
  collisionRadius = 60 * scale,
  droppedBatteryRadius = 10, -- Loot size is independent of vehicle scale; share placement and pickup geometry.
  vehicleBody = { halfLength = 49 * scale, halfWidth = 34 * scale, releasePadding = 2 * scale },
  knockbackDecay = 5,
  collision = {
    frontDot = 0.65,
    minClosing = 40,
    normalStun = 0.65,
    boostStun = 1,
    protection = 1.6,
    releaseGap = 4 * scale,
  },
  pickupRadius = 56 * scale, -- Magnet range, independent of vehicle collision radius.
  resources = {
    initial = density(36),
    refillInterval = 10 / supplySpeed,
    refillBatch = density(6),
    groundCap = density(42),
    stopRemaining = 10,
    stages = {
      { at = 0, inner = 260 * mapScale, outer = 470 * mapScale },
      { at = 25, inner = 160 * mapScale, outer = 340 * mapScale },
      { at = 50, inner = 70 * mapScale, outer = 230 * mapScale },
      { at = 75, inner = 0, outer = 140 * mapScale },
    },
    sectors = 6,
    attemptsPerBattery = 160,
  },
}
