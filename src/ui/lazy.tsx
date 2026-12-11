import { lazy, Suspense, type ComponentProps, type ComponentType } from 'react';

/** Code-split a named export: its chunk downloads the first time the screen is shown, not on first load. */
function split<T extends ComponentType<any>>(load: () => Promise<T>): ComponentType<ComponentProps<T>> {
  const Lazy = lazy(async () => ({ default: await load() })) as unknown as ComponentType<any>;
  return (props) => (
    <Suspense fallback={null}>
      <Lazy {...props} />
    </Suspense>
  );
}

export const SuggestionsView = split(() => import('./suggest').then((m) => m.SuggestionsView));
export const ColumnGuide = split(() => import('./columnGuide').then((m) => m.ColumnGuide));
export const ColumnsView = split(() => import('./views/columns').then((m) => m.ColumnsView));
export const MerchantsView = split(() => import('./views/merchants').then((m) => m.MerchantsView));
export const PlanView = split(() => import('./views/plan').then((m) => m.PlanView));
export const VerdictView = split(() => import('./labsView').then((m) => m.VerdictView));
export const PrivacyPage = split(() => import('./labsView').then((m) => m.PrivacyPage));
export const TransferPanel = split(() => import('./syncModal').then((m) => m.TransferPanel));
export const ValuesDrawer = split(() => import('./valuesDrawer').then((m) => m.ValuesDrawer));
export const Feedback = split(() => import('./feedback').then((m) => m.Feedback));
export const CheatExport = split(() => import('./labsView').then((m) => m.CheatExport));
export const RemindersBar = split(() => import('./labsView').then((m) => m.RemindersBar));
export const SyncImportBanner = split(() => import('./syncModal').then((m) => m.SyncImportBanner));
export const WalletView = split(() => import('./views/wallet').then((m) => m.WalletView));
export const ThisQuarter = split(() => import('./views/wallet').then((m) => m.ThisQuarter));
