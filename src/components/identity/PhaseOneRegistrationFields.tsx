import React from 'react';
import { Pressable, Text, TextInput, View } from 'react-native';

export type PhaseOneField = {
  key: string;
  label: string;
  type?: string;
  required?: boolean;
  options?: string[];
  placeholder?: string;
  locked?: boolean;
};

type Props = {
  fields: PhaseOneField[];
  payload: Record<string, any>;
  setField: (key: string, value: any) => void;
  palette: any;
  editableForField?: (key: string) => boolean;
  fieldMeta?: (key: string) => { suffix?: string; instruction?: string };
};

/**
 * Single schema-driven Phase 1 field renderer shared by farmer self-registration
 * and Nigeria Agent-assisted registration. Field definitions always come from
 * the immutable jurisdiction configuration snapshot/RPC response.
 */
export default function PhaseOneRegistrationFields({
  fields, payload, setField, palette, editableForField, fieldMeta,
}: Props) {
  const styles = {
    field: { marginBottom: 10 },
    label: { color: palette.text, fontSize: 11, fontWeight: '800' as const, marginBottom: 7 },
    input: { backgroundColor: palette.surface, borderColor: palette.border, borderWidth: 1, borderRadius: 10, color: palette.text, padding: 13, marginBottom: 8, fontSize: 13 },
    options: { flexDirection: 'row' as const, flexWrap: 'wrap' as const, gap: 7 },
    option: { padding: 9, borderWidth: 1, borderColor: palette.border, borderRadius: 8 },
    optionOn: { borderColor: palette.neon, backgroundColor: 'rgba(0,255,136,0.1)' },
    optionText: { color: palette.textMuted, fontSize: 11 },
    optionTextOn: { color: palette.neon, fontWeight: '900' as const },
    copy: { color: palette.textMuted, fontSize: 11, lineHeight: 17, marginTop: 4, marginBottom: 8 },
  };

  return <>{fields.map((field) => {
    const value = payload[field.key] ?? '';
    const editable = field.locked === true ? false : (editableForField ? editableForField(field.key) : true);
    const meta = fieldMeta ? fieldMeta(field.key) : {};
    const suffix = meta.suffix ? ' · ' + meta.suffix : '';
    const instruction = meta.instruction;
    if (field.type === 'select') {
      return <View key={field.key} style={[styles.field, !editable && { opacity: 0.65 }]}>
        <Text style={styles.label}>{field.label}{field.required ? ' *' : ''}{field.locked ? ' · LOCKED TO SIGNUP ACCOUNT' : ''}{suffix}</Text>
        <View style={styles.options}>{(field.options || []).map((option) =>
          <Pressable key={option} disabled={!editable} onPress={() => setField(field.key, option)}
            style={[styles.option, value === option && styles.optionOn, !editable && { opacity: 0.7 }]}>
            <Text style={[styles.optionText, value === option && styles.optionTextOn]}>{option}</Text>
          </Pressable>)}</View>
        {instruction ? <Text style={styles.copy}>{instruction}</Text> : null}
      </View>;
    }
    if (field.type === 'boolean') {
      return <Pressable key={field.key} disabled={!editable} onPress={() => setField(field.key, !value)}
        style={[styles.field, !editable && { opacity: 0.65 }]}>
        <Text style={styles.label}>{field.label}{field.required ? ' *' : ''} · {value ? 'YES' : 'NO'}{suffix}</Text>
        {instruction ? <Text style={styles.copy}>{instruction}</Text> : null}
      </Pressable>;
    }
    return <View key={field.key} style={[styles.field, !editable && { opacity: 0.65 }]}>
      <Text style={styles.label}>{field.label}{field.required ? ' *' : ''}{suffix}</Text>
      <TextInput editable={editable} value={String(value)} onChangeText={(next) => setField(field.key, next)}
        placeholder={field.placeholder || (field.type === 'date' ? 'YYYY-MM-DD' : field.label)}
        placeholderTextColor={palette.textDim}
        keyboardType={field.type === 'number' ? 'numeric' : field.type === 'email' ? 'email-address' : field.type === 'phone' ? 'phone-pad' : 'default'}
        autoCapitalize={field.type === 'email' ? 'none' : 'sentences'}
        multiline={field.type === 'textarea'}
        style={[styles.input, field.type === 'textarea' && { minHeight: 90, textAlignVertical: 'top' }, !editable && { opacity: 0.7 }]} />
      {instruction ? <Text style={styles.copy}>{instruction}</Text> : null}
    </View>;
  })}</>;
}
