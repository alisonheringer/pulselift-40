// Ambient browser & runtime declarations for concatenated browser bundle (P.9 / Onda 12)

interface Document {
  ariaNotify?: (message: string, options?: any) => void;
}

interface Navigator {
  bluetooth?: {
    requestDevice: (options: any) => Promise<any>;
  };
}

type SyncHttpError = Error & {
  code?: string;
  isNetworkError?: boolean;
  httpStatus?: number;
  isServerError?: boolean;
};
