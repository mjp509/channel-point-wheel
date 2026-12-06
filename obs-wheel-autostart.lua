-- OBS script: starts the wheel when OBS opens and stops it when OBS closes (Windows).
-- Add it once in OBS: Tools > Scripts > "+" > pick this file. OBS then runs it on every launch.
obs = obslua

local function here(file)
  return (script_path() .. file):gsub("/", "\\")
end

function script_description()
  return "Starts the Channel Point Wheel when OBS opens and stops it when OBS closes.\n" ..
         "Log file: wheel.log in the wheel's folder."
end

function script_load(settings)
  -- "start /min" returns right away, so OBS never waits on it.
  os.execute('start "" /min cmd /c "' .. here("start-wheel.bat") .. '"')
end

function script_unload()
  -- Runs when OBS exits (or when this script is removed or reloaded).
  os.execute('cmd /c "' .. here("stop-wheel.bat") .. '"')
end
