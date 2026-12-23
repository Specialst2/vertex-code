-- Read metadata only. Never require a module, run game code or send source.
local function run()
    local index = {}
    local editor=game:GetService("ScriptEditorService")
    local sources=0
    local function analyze(node,row)
        if sources>=18 then return end
        sources+=1
        local ok,source=pcall(function() return editor:GetEditorSource(node) end)
        if not ok then return end
        source=source:sub(1,8192)
        local dependencies, signals = {}, {}
        local function add(name)
            if #dependencies<4 and #name<=65 and not table.find(dependencies,name) then
                table.insert(dependencies,name)
            end
        end
        for name in source:gmatch("require%s*%(%s*([%a_][%w_%.]*)%s*%)") do add(name) end
        for name in source:gmatch([=[:WaitForChild%s*%(%s*["']([%a_][%w_ ]*)["']]=]) do add(name) end
        for _,signal in {"Touched","OnServerEvent","FireServer","FireClient","OnClientEvent","OnServerInvoke","CharacterAdded","leaderstats","DataStoreService","Humanoid","UserInputService","TweenService","RenderStepped","GetAttribute","Activated","Checkpoint","Score","Round"} do
            if source:find(signal,1,true) and #signals<6 then table.insert(signals,signal) end
        end
        if #dependencies>0 then row.references=dependencies end
        if #signals>0 then row.signals=signals end
        if source:find("^%s*%-%-!strict") then row.strict=true end
    end
    for _,service in {"ServerScriptService","ReplicatedStorage","StarterPlayer","StarterGui","Workspace","StarterPack","ServerStorage","ReplicatedFirst","Lighting","SoundService"} do
        local root=game:FindFirstChildOfClass(service)
        if not root then continue end
        local queue={{root,root.Name,0}}
        local cursor=1
        local important,objects={},{}
        while cursor<=#queue and #important<15 do
            local node,path,depth=table.unpack(queue[cursor])
            cursor+=1
            if depth>0 then
                local row={path=path,class=node.ClassName}
                if node:IsA("LuaSourceContainer") then
                    if node:IsA("ModuleScript") then row.side="caller"
                    elseif node:IsA("LocalScript") then row.side="client"
                    elseif node.RunContext == Enum.RunContext.Legacy then
                        row.side="server (Legacy)"
                    else row.side=node.RunContext.Name end
                    analyze(node,row)
                    table.insert(important,row)
                elseif node:IsA("RemoteEvent") or node:IsA("RemoteFunction")
                    or node:IsA("UnreliableRemoteEvent") or node:IsA("ScreenGui") or node:IsA("SpawnLocation") then
                    table.insert(important,row)
                elseif #objects<15 and (depth==1 or node:IsA("GuiObject") or node:IsA("Model")
                    or node:IsA("BasePart") or node:IsA("Sound") or node:IsA("Animation") or node:IsA("Folder")) then
                    table.insert(objects,row)
                end
            end
            if depth<6 and #queue<120 then
                for _,child in node:GetChildren() do
                    if #queue>=120 then break end
                    if #path+#child.Name<175 and not child:IsA("Terrain") and not child:IsA("Camera") then
                        table.insert(queue,{child,path.."."..child.Name,depth+1})
                    end
                end
            end
        end
        for _,row in important do table.insert(index,row) end
        for i=1,math.min(#objects,15-#important) do table.insert(index,objects[i]) end
    end
    return {rows=index}
end
