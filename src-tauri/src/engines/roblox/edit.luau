-- Fixed Studio program. The host supplies 'input' as JSON data, never program text.
local editor = game:GetService("ScriptEditorService")
local function resolve(path)
    local node = game
    for name in string.gmatch(path, "[^.]+") do
        local found
        for _, child in node:GetChildren() do
            if child.Name == name then
                assert(not found, "Ambiguous path: "..path)
                found = child
            end
        end
        if not found then return nil end
        node = found
    end
    return node
end

local function parentOf(path)
    return path:match("^(.+)%.([^.]+)$")
end

local function encode(value)
    local kind = typeof(value)
    if kind == "Vector3" then return {value.X, value.Y, value.Z} end
    if kind == "Vector2" then return {value.X, value.Y} end
    if kind == "Color3" then
        assert(math.min(value.R,value.G,value.B)>=0 and math.max(value.R,value.G,value.B)<=1,
            "Cannot safely round-trip this color")
        return {value.R, value.G, value.B}
    end
    if kind == "UDim2" then return {value.X.Scale,value.X.Offset,value.Y.Scale,value.Y.Offset} end
    if kind == "UDim" then return {value.Scale,value.Offset} end
    if kind == "NumberRange" then return {value.Min,value.Max} end
    if kind == "EnumItem" then return tostring(value) end
    assert(kind == "string" or kind == "boolean" or kind == "number", "Unsupported property type "..kind)
    return value
end

local function decode(value, old)
    local kind = typeof(old)
    if kind == "EnumItem" then
        local name = tostring(value):match("([%w_]+)$")
        local item=old.EnumType[name]
        assert(item and (value==name or value==tostring(item)), "Wrong enum or value")
        return item
    end
    if kind == "Color3" and type(value)=="string" then
        assert(value:match("^#?%x%x%x%x%x%x$") or value:match("^#?%x%x%x$"),"Expected #RRGGBB")
        return Color3.fromHex(value)
    end
    if type(value)=="table" then
        if kind == "Vector3" and #value==3 then return Vector3.new(table.unpack(value)) end
        if kind == "Vector2" and #value==2 then return Vector2.new(table.unpack(value)) end
        if kind == "Color3" and #value==3 then
            local low,high=math.min(table.unpack(value)),math.max(table.unpack(value))
            assert(low>=0 and high<=255,"Color components out of range")
            if high>1 then return Color3.fromRGB(table.unpack(value)) end
            return Color3.new(table.unpack(value))
        end
        if kind == "NumberRange" and #value==2 then
            assert(value[2]>=value[1],"Invalid range")
            return NumberRange.new(table.unpack(value))
        end
        if kind == "UDim2" and #value==4 then return UDim2.new(table.unpack(value)) end
        if kind == "UDim" and #value==2 then return UDim.new(table.unpack(value)) end
    end
    assert(kind==type(value), "Expected "..kind)
    return value
end

local function equal(a,b)
    if type(a) ~= "table" then return a==b end
    if type(b) ~= "table" then return false end
    for k,v in a do if not equal(v,b[k]) then return false end end
    for k in b do if a[k]==nil then return false end end
    return true
end

-- Many scalar properties (e.g. Transparency) store 32-bit floats. Accept only
-- exact storage rounding, never a tolerance when comparing live snapshots.
local function stored(actual, requested)
    if actual == requested then return true end
    if type(requested) ~= "number" then return false end
    local bytes = buffer.create(4)
    buffer.writef32(bytes, 0, requested)
    return actual == buffer.readf32(bytes, 0)
end

local function verify(node, values)
    for key,value in values do
        if key=="Orientation" and typeof(value)=="Vector3" then
            -- Equivalent Euler angles can differ by 180 degrees. Compare the
            -- actual rotations after storage, never loosen snapshot equality.
            local function rotation(a)
                return CFrame.fromOrientation(math.rad(a.X),math.rad(a.Y),math.rad(a.Z))
            end
            local a,b=rotation(value),rotation(node[key])
            -- Near zero, acos-based axis angles amplify float error.
            assert((a.RightVector-b.RightVector).Magnitude<0.0001
                and (a.UpVector-b.UpVector).Magnitude<0.0001
                and (a.LookVector-b.LookVector).Magnitude<0.0001,
                "Studio adjusted Orientation on "..node.Name)
        else
            assert(stored(node[key],value),"Studio adjusted "..node.Name.."."..key..". Inspect the result.")
        end
    end
end

local function snapshot(node, change)
    local state = {className=node.ClassName, identity=node:GetDebugId(64)}
    if next(change.properties) then
        state.properties={}
        for key in change.properties do state.properties[key]=encode(node[key]) end
    end
    if change.source ~= nil then
        assert(node:IsA("LuaSourceContainer"),"Expected a script at "..change.path)
        state.source=editor:GetEditorSource(node)
        assert(#state.source <= 48000, "Script too large for a safe preview")
    end
    return state
end

local function run()
    assert(not game:GetService("RunService"):IsRunning(), "Stop play before editing")
    local states, plan, created = {}, {}, {}
    for i,change in input.changes do
        local node=resolve(change.path)
        local parentPath,name=parentOf(change.destination or change.path)
        local parent=created[parentPath] or resolve(parentPath)
        assert(parent, "Parent not found: "..parentPath)
        local state
        if change.op=="create" then
            assert(not node,"Path already exists: "..change.path)
            node=Instance.new(change.className)
            node.Name=name
            created[change.path]=node
            state={className=node.ClassName}
        else
            assert(node,"Missing: "..change.path)
            state=snapshot(node,change)
            if change.op=="move" then
                assert(not resolve(change.destination),"Destination exists")
                assert(parent~=node and not parent:IsDescendantOf(node),"Invalid move")
            end
        end
        if not created[parentPath] then state.parent=parent:GetDebugId(64) end
        if input.expected then
            assert(equal(state,input.expected[i]),"Changed since preview: "..change.path)
        end
        local values={}
        for key,value in change.properties do
            local ok,converted=pcall(function() return decode(value,node[key]) end)
            assert(ok and converted~=nil,"Unsupported value for "..change.path.."."..key)
            values[key]=converted
        end
        if change.source~=nil then assert(node:IsA("LuaSourceContainer"),"Source requires a script") end
        -- Validate assignments on detached creations before changing the live tree.
        if change.op=="create" then
            for key,value in values do node[key]=value end
            verify(node,values)
        end
        states[i]=state
        plan[i]={node=node, parent=parent, name=name, values=values}
    end
    if not input.expected then return states end

    -- Every precondition is checked before the first write. Script editor
    -- callbacks can yield, so recheck each target immediately before writing.
    local function apply(i,change)
        local step=plan[i]
        local node=step.node
        local parentPath=parentOf(change.destination or change.path)
        assert(resolve(parentPath)==step.parent,"Parent changed")
        if change.op=="create" then
            assert(not resolve(change.path),"Path occupied: "..change.path)
            if change.source~=nil then node.Source=change.source end
        else
            assert(resolve(change.path)==node,"Target changed")
            local current=snapshot(node,change)
            current.parent=states[i].parent
            assert(equal(current,states[i]),"Concurrent change: "..change.path)
            if change.source~=nil then
                editor:UpdateSourceAsync(node,function(old)
                    if old~=states[i].source then return nil end
                    return change.source
                end)
                assert(editor:GetEditorSource(node)==change.source,"Script changed or update declined")
            end
        end
        if change.op=="update" then
            for key,value in step.values do node[key]=value end
        end
        if change.op=="move" then
            assert(not resolve(change.destination),"Destination changed")
            node.Name=step.name
        end
        if change.op~="update" then node.Parent=step.parent end
        assert(resolve(change.destination or change.path)==node,"Could not verify path")
        local after=snapshot(node,change)
        if change.source~=nil then assert(after.source==change.source,"Source mismatch") end
        verify(node,step.values)
        after.parent=step.parent:GetDebugId(64)
        states[i]=after
    end
    for i,change in input.changes do
        local ok,problem=pcall(apply,i,change)
        if not ok then
            return {failedAt=i,problem=tostring(problem):sub(1,200)}
        end
    end
    return states
end
