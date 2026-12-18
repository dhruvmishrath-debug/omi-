import {NativeModules, Platform} from 'react-native';
import type {LocalHistory} from '../models';

export const DRIVE_SCOPE = 'https://www.googleapis.com/auth/drive.appdata';
export type RemoteRequest = {title: string | null; prompt: string; mode?: string};
export type RemoteResult = {title: string; text: string; error?: boolean};
type DriveFile = {id: string; name: string};
type Job = RemoteRequest & {state: 'queued' | 'running' | 'done'; created: number; result?: RemoteResult};

async function token(): Promise<string> {
  if (Platform.OS === 'android') {
    const {GoogleSignin} = require('@react-native-google-signin/google-signin');
    return (await GoogleSignin.getTokens()).accessToken;
  }
  const result = await NativeModules.OmiGoogle.account('token');
  if (!result?.accessToken) throw new Error('Sign in again to connect Omi devices.');
  return result.accessToken;
}

export class GoogleSync {
  private credential = '';
  private expires = 0;
  constructor(private readonly accountId: string) {}

  private async call(path: string, init: RequestInit = {}, retry = true): Promise<Response> {
    if (Date.now() >= this.expires) {
      this.credential = await token();
      this.expires = Date.now() + 45 * 60_000;
    }
    const response = await fetch('https://www.googleapis.com' + path, {
      ...init, headers: {...init.headers, Authorization: 'Bearer ' + this.credential},
    });
    if (response.status === 401 && retry) {
      this.expires = 0;
      return this.call(path, init, false);
    }
    if (response.status === 403) throw new Error('Google Drive sync is unavailable. Enable the Drive API in your Google Cloud project and sign in again.');
    if (!response.ok) throw new Error('Google sync request failed (' + response.status + ').');
    return response;
  }

  async files(prefix: string): Promise<DriveFile[]> {
    let page = '';
    const files: DriveFile[] = [];
    do {
      const query = encodeURIComponent("trashed = false and name contains '" + prefix + "'");
      const data = await (await this.call('/drive/v3/files?spaces=appDataFolder&q=' + query +
        '&fields=nextPageToken,files(id,name)&pageSize=100' + (page ? '&pageToken=' + encodeURIComponent(page) : ''))).json();
      files.push(...(data.files ?? []).filter((file: DriveFile) => file.name.startsWith(prefix)));
      page = data.nextPageToken || '';
    } while (page);
    return files;
  }

  private async read<T>(id: string): Promise<T> {
    return (await this.call('/drive/v3/files/' + encodeURIComponent(id) + '?alt=media')).json();
  }

  private async write(name: string, value: unknown, id?: string): Promise<string> {
    if (id) {
      await this.call('/upload/drive/v3/files/' + encodeURIComponent(id) + '?uploadType=media', {
        method: 'PATCH', headers: {'Content-Type': 'application/json'}, body: JSON.stringify(value),
      });
      return id;
    }
    const boundary = 'omi_sync_' + Date.now();
    const body = '--' + boundary + '\r\nContent-Type: application/json\r\n\r\n' +
      JSON.stringify({name, parents: ['appDataFolder']}) +
      '\r\n--' + boundary + '\r\nContent-Type: application/json\r\n\r\n' +
      JSON.stringify(value) + '\r\n--' + boundary + '--\r\n';
    const result = await (await this.call('/upload/drive/v3/files?uploadType=multipart&fields=id', {
      method: 'POST', headers: {'Content-Type': 'multipart/related; boundary=' + boundary}, body,
    })).json();
    return result.id;
  }

  private get prefix() { return 'omi-v1-' + this.accountId + '-'; }

  async publish(history: LocalHistory, model: string, workspace?: string) {
    const name = this.prefix + 'history';
    const existing = (await this.files(name)).find(file => file.name === name);
    await this.write(name, {history, model, workspace, updated: Date.now()}, existing?.id);
  }

  async publishPhone(device: string, history: LocalHistory) {
    const name = this.prefix + 'phone-' + device;
    const existing = (await this.files(name)).find(file => file.name === name);
    await this.write(name, history, existing?.id);
  }

  async phoneSnapshots(): Promise<LocalHistory[]> {
    const files = await this.files(this.prefix + 'phone-');
    return Promise.all(files.map(file => this.read<LocalHistory>(file.id)));
  }

  async snapshot(): Promise<{history: LocalHistory; model: string; workspace?: string; updated: number}> {
    const file = (await this.files(this.prefix + 'history')).find(item => item.name === this.prefix + 'history');
    if (!file) throw new Error('Open Omi on your Mac and sign in with this Google account.');
    return this.read(file.id);
  }

  async send(request: RemoteRequest, signal: AbortSignal): Promise<RemoteResult> {
    if (signal.aborted) throw new Error('Stopped by you.');
    const name = this.prefix + 'job-' + Date.now() + '-' + Math.random().toString(36).slice(2);
    const id = await this.write(name, {...request, state: 'queued', created: Date.now()} satisfies Job);
    while (!signal.aborted) {
      const job = await this.read<Job>(id);
      if (signal.aborted) break;
      if (job.state === 'done' && job.result) {
        await this.call('/drive/v3/files/' + encodeURIComponent(id), {method: 'DELETE'}).catch(() => {});
        if (job.result.error) throw new Error(job.result.text);
        return job.result;
      }
      await new Promise<void>(resolve => setTimeout(resolve, 2000));
    }
    await this.write(this.prefix + 'cancel-' + id, {created:Date.now()});
    throw new Error('Stopped by you.');
  }

  async cancellation(id: string): Promise<DriveFile | undefined> {
    const name = this.prefix + 'cancel-' + id;
    return (await this.files(name)).find(file => file.name === name);
  }

  async next(): Promise<{id: string; job: Job} | null> {
    for (const file of await this.files(this.prefix + 'job-')) {
      const job = await this.read<Job>(file.id);
      if (job.state !== 'queued') continue;
      if (await this.cancellation(file.id)) {
        await this.complete(file.id, job, {title: job.title || '', text: 'Stopped by you.', error:true});
        continue;
      }
      if (Date.now() - job.created > 10 * 60_000) {
        await this.complete(file.id, job, {title: job.title || '', text: 'This request expired. Please send it again.', error: true});
        continue;
      }
      if (typeof job.prompt !== 'string' || !job.prompt.trim() || job.prompt.length > 24000) continue;
      await this.write('', {...job, state: 'running'}, file.id);
      return {id: file.id, job};
    }
    return null;
  }

  async complete(id: string, job: Job, result: RemoteResult) {
    const cancelled = await this.cancellation(id);
    if (cancelled) {
      await this.call('/drive/v3/files/' + encodeURIComponent(id), {method:'DELETE'});
      await this.call('/drive/v3/files/' + encodeURIComponent(cancelled.id), {method:'DELETE'});
      return;
    }
    await this.write('', {...job, state: 'done', result}, id);
  }
}
