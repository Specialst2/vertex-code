-- Bounded, read-only comparison. Presence never proves that a write succeeded.
local function check(path, class)
    local node=game
    for name in path:gmatch("[^.]+") do
        local found
        for _,child in node:GetChildren() do
            if child.Name==name then
                if found then return "ambiguous" end
                found=child
            end
        end
        if not found then return "absent" end
        node=found
    end
    return if node.ClassName==class then "present" else "different class"
end
local function run()
    local result={}
    for i,row in input do
        local status=check(row.path,row.className)
        if row.destination then status=status.." → "..check(row.destination,row.className) end
        result[i]=status
    end
    return result
end
