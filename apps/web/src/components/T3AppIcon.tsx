// The production icon, as GitHub shows the Vertex Code app, whatever this build's channel.
import appIconUrl from "../../../../assets/icon.png";

export function T3AppIcon(props: { readonly className?: string }) {
  return <img src={appIconUrl} alt="" className={props.className} />;
}
