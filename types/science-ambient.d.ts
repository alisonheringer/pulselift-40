// Optional runtime globals provided by persistence.js and utils.js in the full browser bundle.
// Included only by tsconfig.science.json so pure-science modules can be checked in isolation
// with strict: true without conflicting with declarations in tsconfig.json.
declare const appState: AppState | undefined;
declare const dashboardData: DashboardData | undefined;
declare function normalizeToISODate(input: string | Date | null | undefined): string;
