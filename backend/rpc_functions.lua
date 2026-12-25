local logger     = require("logger")
local millennium = require("millennium")
local fs         = require("fs")
local utils      = require("utils")

local json_ok, raw_json = pcall(require, "cjson")
if not json_ok then
    json_ok, raw_json = pcall(require, "json")
end
if not json_ok or type(raw_json) ~= "table" then
    error("Failed to load JSON module (cjson/json): " .. tostring(raw_json))
end

local cjson = {
    encode = function(value)
        local ok, res = pcall(raw_json.encode, value)
        if not ok then
            logger:error("JSON encode error: " .. tostring(res))
            return '{"ok":false,"error":"JSON encode failed"}'
        end
        return res
    end,
    decode = function(str)
        local ok, res = pcall(raw_json.decode, str)
        if not ok then
            return nil, tostring(res)
        end
        return res, nil
    end,
}

local PLUGIN_ID = "com.sho.steamcloudswitch"
local SETTINGS_CONFIG_KEY = "settings_json"

local DEFAULT_SETTINGS = {
    enableLibraryQuickButton = true,
    enableSteamSettingsSection = true,
    enableToasts = true,
}

local function get_data_dir()
    local install_path = millennium.get_install_path()
    return fs.join(install_path, "data", PLUGIN_ID)
end

local function ensure_data_dir()
    local dir = get_data_dir()
    if not fs.exists(dir) then
        local ok, err = fs.create_directories(dir)
        if ok == nil and not fs.exists(dir) then
            return nil, err or "Failed to create data directory"
        end
    end
    return dir, nil
end

local function get_settings_path()
    return fs.join(get_data_dir(), "settings.json")
end

local function normalize_settings(raw)
    local result = {
        enableLibraryQuickButton = DEFAULT_SETTINGS.enableLibraryQuickButton,
        enableSteamSettingsSection = DEFAULT_SETTINGS.enableSteamSettingsSection,
        enableToasts = DEFAULT_SETTINGS.enableToasts,
    }
    if type(raw) == "table" then
        if type(raw.enableLibraryQuickButton) == "boolean" then
            result.enableLibraryQuickButton = raw.enableLibraryQuickButton
        end
        if type(raw.enableSteamSettingsSection) == "boolean" then
            result.enableSteamSettingsSection = raw.enableSteamSettingsSection
        end
        if type(raw.enableToasts) == "boolean" then
            result.enableToasts = raw.enableToasts
        end
    end
    return result
end

local function read_json_with_fallback(file_path, config_key)
    local exists_ok, file_exists = pcall(fs.exists, file_path)
    if exists_ok and file_exists then
        local read_ok, content, err = pcall(utils.read_file, file_path)
        if read_ok and type(content) == "string" and #content > 0 then
            return content, file_path
        end
        if err then
            logger:warn("Failed reading " .. file_path .. ": " .. tostring(err))
        end
    end

    if millennium.config and millennium.config.get then
        local call_ok, cached, cfg_err = pcall(millennium.config.get, config_key)
        if not call_ok then
            logger:warn("millennium.config.get threw for " .. config_key .. ": " .. tostring(cached))
            return nil, nil
        end
        if cfg_err then
            logger:warn("Failed reading config key " .. config_key .. ": " .. tostring(cfg_err))
            return nil, nil
        end
        if type(cached) == "string" and #cached > 0 then
            return cached, "millennium.config:" .. config_key
        end
        if type(cached) == "table" then
            return cjson.encode(cached), "millennium.config:" .. config_key
        end
    end
    return nil, nil
end

local function write_json_with_mirror(file_path, config_key, payload)
    local wrote_file = false
    local file_err = nil

    local dir_call_ok, dir, dir_err = pcall(ensure_data_dir)
    if dir_call_ok and dir then
        local write_call_ok, ok, err = pcall(utils.write_file, file_path, payload)
        if write_call_ok and ok then
            wrote_file = true
        else
            file_err = (write_call_ok and (err or "Failed to write file")) or tostring(ok)
            logger:warn("Failed writing " .. file_path .. ": " .. tostring(file_err))
        end
    else
        file_err = dir_call_ok and dir_err or tostring(dir)
        logger:warn("Failed ensuring data dir: " .. tostring(file_err))
    end

    local cfg_ok = false
    local cfg_err = nil
    if millennium.config and millennium.config.set then
        local call_ok, ok, err = pcall(millennium.config.set, config_key, payload)
        if call_ok and ok then
            cfg_ok = true
        else
            cfg_err = call_ok and err or tostring(ok)
            if cfg_err then
                logger:warn("Failed mirroring config key " .. config_key .. ": " .. tostring(cfg_err))
            end
        end
    end

    if wrote_file or cfg_ok then
        return true, wrote_file and file_path or ("millennium.config:" .. config_key), nil
    end
    return false, "", file_err or cfg_err or "Failed to persist JSON"
end

---@ffi
--- Save optional plugin UI/behavior settings as JSON.
---@param settingsJson string JSON object with boolean plugin setting flags
---@return string JSON response with ok and normalized settings
function savePluginSettings(settingsJson)
    local decoded = nil
    local decode_err = nil
    if type(settingsJson) == "table" then
        decoded = settingsJson
    elseif type(settingsJson) == "string" then
        decoded, decode_err = cjson.decode(settingsJson)
    else
        return cjson.encode({ ok = false, error = "Invalid settings payload type" })
    end

    if type(decoded) ~= "table" then
        logger:error("savePluginSettings decode failed: " .. tostring(decode_err))
        return cjson.encode({ ok = false, error = "Invalid settings JSON: " .. tostring(decode_err) })
    end

    local settings = normalize_settings(decoded)
    local payload = cjson.encode(settings)

    local ok, location, save_err = write_json_with_mirror(
        get_settings_path(),
        SETTINGS_CONFIG_KEY,
        payload
    )

    if not ok then
        logger:error("savePluginSettings failed: " .. tostring(save_err))
        return cjson.encode({ ok = false, error = tostring(save_err) })
    end

    logger:info("Saved plugin settings to " .. location)
    return cjson.encode({
        ok = true,
        settings = settings,
    })
end

---@ffi
--- Load optional plugin UI/behavior settings as JSON.
---@return string JSON response with ok and settings object
function loadPluginSettings()
    local raw, source = read_json_with_fallback(get_settings_path(), SETTINGS_CONFIG_KEY)
    if not raw then
        return cjson.encode({
            ok = true,
            settings = normalize_settings(nil),
        })
    end

    local decoded, decode_err = cjson.decode(raw)
    if type(decoded) ~= "table" then
        logger:warn("loadPluginSettings decode failed from " .. tostring(source) .. ": " .. tostring(decode_err))
        return cjson.encode({
            ok = true,
            settings = normalize_settings(nil),
        })
    end

    return cjson.encode({
        ok = true,
        settings = normalize_settings(decoded),
    })
end

logger:info("Registered Steam Cloud Switch RPC functions")
