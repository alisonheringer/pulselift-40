// Ambient declarations for Google Apps Script (V8 runtime) used by apps-script/Code.gs.
// Zero external npm dependencies; kept strictly synchronized with services used in Code.gs.

interface GasProperties {
  getProperty(key: string): string | null;
  setProperty(key: string, value: string): GasProperties;
  deleteProperty(key: string): GasProperties;
}

interface GasPropertiesService {
  getScriptProperties(): GasProperties;
}

interface GasTextOutput {
  setMimeType(mimeType: string): GasTextOutput;
  getContent(): string;
}

interface GasContentService {
  MimeType: {
    JSON: string;
    TEXT: string;
  };
  createTextOutput(content?: string): GasTextOutput;
}

interface GasBlob {
  getBytes(): number[];
}

interface GasUtilities {
  getUuid(): string;
  newBlob(data: string | number[], contentType?: string, name?: string): GasBlob;
  formatDate(date: Date, timeZone: string, format: string): string;
}

interface GasLock {
  waitLock(timeoutInMillis: number): void;
  tryLock(timeoutInMillis: number): boolean;
  releaseLock(): void;
}

interface GasLockService {
  getScriptLock(): GasLock;
}

interface GasCache {
  get(key: string): string | null;
  put(key: string, value: string, expirationInSeconds?: number): void;
  remove(key: string): void;
}

interface GasCacheService {
  getScriptCache(): GasCache;
}

interface GasRange {
  getValues(): any[][];
  getDisplayValues(): string[][];
  setValues(values: any[][]): GasRange;
  setValue(value: any): GasRange;
  setNumberFormat(numberFormat: string): GasRange;
  setFormula(formula: string): GasRange;
  setFormulas(formulas: string[][]): GasRange;
}

interface GasSheet {
  getLastRow(): number;
  getMaxColumns(): number;
  insertColumnsAfter(afterPosition: number, howMany: number): GasSheet;
  getRange(a1Notation: string): GasRange;
  getRange(row: number, column: number, numRows?: number, numColumns?: number): GasRange;
  deleteRow(rowPosition: number): void;
  setFrozenRows(rows: number): void;
  setName(name: string): GasSheet;
}

interface GasSpreadsheet {
  getSheetByName(name: string): GasSheet | null;
  getSheets(): GasSheet[];
  insertSheet(sheetName?: string): GasSheet;
  copy(name: string): GasSpreadsheet;
}

interface GasSpreadsheetApp {
  openById(id: string): GasSpreadsheet;
  flush(): void;
}

interface GasDriveFile {
  makeCopy(name: string, destination?: GasDriveFolder): GasDriveFile;
  getId(): string;
  getName(): string;
  getDateCreated(): Date;
  getLastUpdated(): Date;
  getSize(): number;
  getBlob(): GasBlob;
  setTrashed(trashed: boolean): GasDriveFile;
}

interface GasDriveFileIterator {
  hasNext(): boolean;
  next(): GasDriveFile;
}

interface GasDriveFolderIterator {
  hasNext(): boolean;
  next(): GasDriveFolder;
}

interface GasDriveFolder {
  getFiles(): GasDriveFileIterator;
  getFoldersByName(name: string): GasDriveFolderIterator;
}

interface GasDriveApp {
  getFileById(id: string): GasDriveFile;
  getFolderById(id: string): GasDriveFolder;
}

interface GasTrigger {
  getHandlerFunction(): string;
}

interface GasClockTriggerBuilder {
  onWeekDay(day: string): GasClockTriggerBuilder;
  atHour(hour: number): GasClockTriggerBuilder;
  everyHours(n: number): GasClockTriggerBuilder;
  create(): GasTrigger;
}

interface GasTriggerBuilder {
  timeBased(): GasClockTriggerBuilder;
}

interface GasScriptApp {
  WeekDay: {
    SUNDAY: string;
    MONDAY: string;
    TUESDAY: string;
    WEDNESDAY: string;
    THURSDAY: string;
    FRIDAY: string;
    SATURDAY: string;
  };
  getProjectTriggers(): GasTrigger[];
  deleteTrigger(trigger: GasTrigger): void;
  newTrigger(functionName: string): GasTriggerBuilder;
}

interface GasDoPostEvent {
  postData?: {
    contents?: string;
    type?: string;
    length?: number;
  };
  parameter?: Record<string, string>;
}

interface GasDoGetEvent {
  parameter?: Record<string, string>;
}

interface GasMailOptions {
  to: string;
  subject: string;
  body?: string;
  htmlBody?: string;
}

interface GasMailApp {
  sendEmail(options: GasMailOptions): void;
}

interface GasUser {
  getEmail(): string;
}

interface GasSession {
  getEffectiveUser(): GasUser;
}

declare const PropertiesService: GasPropertiesService;
declare const ContentService: GasContentService;
declare const Utilities: GasUtilities;
declare const LockService: GasLockService;
declare const CacheService: GasCacheService;
declare const SpreadsheetApp: GasSpreadsheetApp;
declare const DriveApp: GasDriveApp;
declare const ScriptApp: GasScriptApp;
declare const MailApp: GasMailApp;
declare const Session: GasSession;
