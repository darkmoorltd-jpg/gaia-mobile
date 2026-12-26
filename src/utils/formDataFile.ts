// expo/fetch-compatible FormData file part.
// SDK 58's expo/fetch rejects React Native's legacy { uri, name, type }
// part with "Unsupported FormDataPart implementation".
// Backing it with expo-file-system's File.bytes() satisfies the runtime
// while preserving the original filename and MIME type.

import { File } from 'expo-file-system';

export interface FormDataFileInput {
  uri: string;
  name: string;
  type: string;
}

export function formDataFile({ uri, name, type }: FormDataFileInput) {
  return {
    name,
    type,
    bytes: () => new File(uri).bytes(),
  };
}
