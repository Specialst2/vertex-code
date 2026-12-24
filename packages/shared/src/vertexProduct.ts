// The build selects an identity once for all three processes. A shell variable
// inherited at launch must never turn a Labs install into the stable app.
declare const __VERTEX_LABS__: boolean;

export const vertexRepository = "Specialst2/vertex-code";
export const vertexRepositoryUrl = `https://github.com/${vertexRepository}`;
export const vertexReleasesUrl = `${vertexRepositoryUrl}/releases`;

/** Published Labs releases use the build number alone in their tag. */
export function vertexReleaseTag(version: string) {
  const build = /^\d+\.\d+\.\d+-labs\.(\d+\.\d+)$/.exec(version)?.[1];
  return build ? `labs-${build}` : `v${version}`;
}

export function vertexProduct(labs: boolean) {
  return labs
    ? ({
        name: "Vertex Labs",
        stage: "Labs",
        bundleId: "com.specbuilds.vertexlabs",
        slug: "vertex-labs",
        profile: "vertex-labs",
        home: ".vertex-labs",
        homeVariable: "VERTEX_LABS_HOME",
        scheme: "vertexcode-labs",
        mark: "#6236ce",
      } as const)
    : ({
        name: "Vertex Code",
        stage: "Stable",
        // Retain the installed identity and profile across the V2 Finder rename.
        bundleId: "com.specbuilds.vertexcode.v2",
        slug: "vertex-code",
        profile: "vertex-code-v2",
        home: ".vertex-code",
        homeVariable: "VERTEX_CODE_HOME",
        scheme: "vertexcode",
        mark: "#191919",
      } as const);
}

export const vertex = vertexProduct(typeof __VERTEX_LABS__ !== "undefined" && __VERTEX_LABS__);
