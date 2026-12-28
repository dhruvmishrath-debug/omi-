export const layouts = {
  Classic: {width:720, radius:20, gap:22, mode:'classic', description:'Original workspace'},
  Studio: {width:960, radius:14, gap:18, mode:'cards', description:'Wide conversation cards'},
  Focus: {width:620, radius:26, gap:30, mode:'focus', description:'Icon rail and a quiet reading column'},
  Journal: {width:680, radius:8, gap:26, mode:'journal', description:'Stacked entries and larger text'},
  Console: {width:1040, radius:6, gap:10, mode:'console', description:'Dense rows and compact controls'},
  Lounge: {width:800, radius:30, gap:28, mode:'lounge', description:'Soft panels and stacked tools'},
} as const;
export type LayoutName = keyof typeof layouts;
export function readLayout(value:unknown): LayoutName {
  return typeof value === 'string' && Object.hasOwn(layouts,value) ? value as LayoutName : 'Classic';
}
