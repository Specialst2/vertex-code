-- Read-only geometry. Missing or ambiguous paths never select a substitute.
local function run()
    local function v(x) return {x.X,x.Y,x.Z} end
    local function angles(cf)
        local x,y,z=cf:ToOrientation()
        return {math.deg(x),math.deg(y),math.deg(z)}
    end
    local function find(path)
        local node=game
        for name in path:gmatch("[^.]+") do
            local found
            for _,c in node:GetChildren() do
                if c.Name==name then
                    if found then return nil,"ambiguous" end
                    found=c
                end
            end
            if not found then return nil,"absent" end
            node=found
        end
        return node
    end
    local function overlap(part,cf,size,exclude)
        local params=OverlapParams.new()
        params.MaxParts=13
        params.FilterDescendantsInstances=exclude
        params.FilterType=Enum.RaycastFilterType.Exclude
        local parts=if part then workspace:GetPartsInPart(part,params) else workspace:GetPartBoundsInBox(cf,size,params)
        local hits={}
        for i,p in parts do
            if i>12 then break end
            table.insert(hits,{path=p:GetFullName():sub(1,220),solid=p.CanCollide})
        end
        return {method=if part then "geometry" else "bounds",hits=hits,truncated=#parts>12}
    end
    local camera=workspace.CurrentCamera
    local result={objects={},units="studs, degrees YXZ"}
    if camera then
        result.camera={position=v(camera.CFrame.Position),forward=v(camera.CFrame.LookVector),fov=camera.FieldOfView}
    end
    local reference
    for i,path in input.paths do
        local node,reason=find(path)
        local row={path=path,status=reason or "present"}
        table.insert(result.objects,row)
        if not node then continue end
        row.className=node.ClassName
        local cf,size
        if node:IsA("BasePart") then
            cf,size=node.CFrame,node.Size
            row.solid=node.CanCollide
            row.material=node.Material.Name
            row.color="#"..node.Color:ToHex()
        elseif node:IsA("Model") then
            cf,size=node:GetBoundingBox()
            row.pivot=v(node:GetPivot().Position)
        else continue end
        row.center=v(cf.Position)
        row.size=v(size)
        row.orientation=angles(cf)
        local e=(cf.RightVector:Abs()*size.X+cf.UpVector:Abs()*size.Y+cf.LookVector:Abs()*size.Z)*0.5
        row.min=v(cf.Position-e)
        row.max=v(cf.Position+e)
        if input.offset then row.aligned=v(cf:PointToWorldSpace(Vector3.new(table.unpack(input.offset)))) end
        if i==1 then reference=cf
        elseif reference then
            row.distance=(cf.Position-reference.Position).Magnitude
            row.relative= v(reference:PointToObjectSpace(cf.Position))
        end
        if input.overlaps and node:IsDescendantOf(workspace) then
            row.overlap=overlap(if node:IsA("BasePart") then node else nil,cf,size,{node})
        end
    end
    if input.boxCenter then
        local cf=CFrame.new(table.unpack(input.boxCenter))*CFrame.Angles(0,math.rad(input.boxYaw or 0),0)
        result.region=overlap(nil,cf,Vector3.new(table.unpack(input.boxSize)),{})
    end
    return result
end
