-- Read a bounded sample of the running client's or server's data model.
-- Optional movement is confined to a local playtest's single player.
local function run()
    local runtime = game:GetService("RunService")
    assert(runtime:IsStudio() and runtime:IsRunning(), "No local playtest")
    local players=game:GetService("Players")
    local list=players:GetPlayers()
    local player=players.LocalPlayer or (#list==1 and list[1])
    local function get(path)
        local node=game
        for name in path:gmatch("[^.]+") do
            if name=="$player" and node==game then node=player
            else
                local found
                for _,child in node:GetChildren() do
                    if child.Name==name then
                        assert(not found,"Ambiguous runtime path: "..path)
                        found=child
                    end
                end
                node=found
            end
            if not node then return nil end
        end
        return node
    end
    local result={ready=player and player.Character~=nil or false}
    if input.touch then
        local part=get(input.touch)
        assert(#list==1 and result.ready and part and part:IsA("BasePart"),"Contact test unavailable")
        player.Character:PivotTo(part.CFrame)
        result.moved=true
    end
    if input.paths then
        for _,path in input.paths do
            local obj=get(path)
            local info={exists=obj~=nil}
            if obj then
                info.className=obj.ClassName
                if obj:IsA("ValueBase") then info.value=tostring(obj.Value):sub(1,120) end
                if obj:IsA("TextLabel") or obj:IsA("TextButton") then info.text=obj.Text:sub(1,160) end
                if obj:IsA("BasePart") then
                    info.transparency=obj.Transparency
                    info.canTouch=obj.CanTouch
                    info.color="#"..obj.Color:ToHex()
                    info.position={obj.Position.X,obj.Position.Y,obj.Position.Z}
                end
            end
            result[path]=info
        end
    end
    return result
end
