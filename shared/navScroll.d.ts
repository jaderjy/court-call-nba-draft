export interface HomeSectionScrollArgs {
  scrollY?: number;
  sectionTopDoc: number;
  headerHeight: number;
  scrollHeight: number;
  clientHeight: number;
  margin?: number;
}

export function computeDailyTriggerY(args: Omit<HomeSectionScrollArgs, 'scrollY'>): number;
export function getActiveHomeSection(args: HomeSectionScrollArgs): 'draft' | 'daily';
