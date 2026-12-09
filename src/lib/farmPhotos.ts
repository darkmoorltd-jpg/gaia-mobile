import { supabase } from '../api/supabase';

export type FarmPhoto = {
  id: string;
  url: string;
  caption?: string;
  uploaded_at: string;
};

export async function uploadFarmPhoto(
  farmId: string,
  uri: string,
  caption?: string,
): Promise<FarmPhoto | null> {
  const { data: session } = await supabase.auth.getSession();
  const uid = session?.session?.user?.id;
  if (!uid) throw new Error('Not authenticated');

  const resp = await fetch(uri);
  const blob = await resp.blob();
  const ext = (uri.split('.').pop() || 'jpg').toLowerCase();
  const path = `${farmId}/${Date.now()}.${ext}`;

  const { error: upErr } = await supabase.storage
    .from('farm-photos')
    .upload(path, blob, { contentType: blob.type || 'image/jpeg' });
  if (upErr) throw upErr;

  const { data: row, error: dbErr } = await supabase
    .from('farm_photos')
    .insert({
      farm_id: farmId,
      file_path: path,
      caption: caption || null,
      uploaded_by: uid,
    })
    .select()
    .single();
  if (dbErr) throw dbErr;

  const { data: signed } = await supabase.storage
    .from('farm-photos')
    .createSignedUrl(path, 60 * 60 * 24 * 7);

  return {
    id: row.id,
    url: signed?.signedUrl || '',
    caption: row.caption,
    uploaded_at: row.uploaded_at,
  };
}

export async function listFarmPhotos(farmId: string): Promise<FarmPhoto[]> {
  const { data, error } = await supabase
    .from('farm_photos')
    .select('*')
    .eq('farm_id', farmId)
    .order('uploaded_at', { ascending: false })
    .limit(30);
  if (error || !data) return [];

  const out: FarmPhoto[] = [];
  for (const row of data) {
    const { data: signed } = await supabase.storage
      .from('farm-photos')
      .createSignedUrl(row.file_path, 60 * 60 * 24 * 7);
    if (signed?.signedUrl) {
      out.push({
        id: row.id,
        url: signed.signedUrl,
        caption: row.caption,
        uploaded_at: row.uploaded_at,
      });
    }
  }
  return out;
}

export async function deleteFarmPhoto(photoId: string, filePath: string) {
  await supabase.storage.from('farm-photos').remove([filePath]);
  await supabase.from('farm_photos').delete().eq('id', photoId);
}
