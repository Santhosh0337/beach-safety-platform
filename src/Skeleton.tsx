export function Skeleton({label='Loading'}:{label?:string}) {
  return <span className="alai-skeleton" role="status" aria-label={label}><span/><span/><span/></span>;
}
