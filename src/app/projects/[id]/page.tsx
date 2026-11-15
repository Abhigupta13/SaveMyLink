import ProjectWorkspaceClient from './ProjectWorkspaceClient';
import FeatureOff from '@/components/FeatureOff';
import { getHiddenFeatures } from '@/actions/features';

export default async function ProjectWorkspacePage(props: PageProps<'/projects/[id]'>) {
  const hidden = await getHiddenFeatures();
  if (hidden.includes('projects')) return <FeatureOff feature="projects" />;
  const { id } = await props.params;
  return <ProjectWorkspaceClient projectId={id} />;
}
