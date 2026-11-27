import { mkdir, readFile, writeFile, rename, readdir } from 'node:fs/promises';
import { join } from 'node:path';
import { randomUUID } from 'node:crypto';
import { setTimeout as delay } from 'node:timers/promises';
import { documentSchema, type ProjectDocument, type Progress } from '../domain/schemas';
import { withUml } from '../domain/uml';

export type Job = { id: string; idea: string; status: 'queued' | 'running' | 'completed' | 'failed' | 'cancelled'; createdAt: string; updatedAt: string; progress: Progress; resultId?: string; error?: string };
export class ProjectStore {
  private writes = new Map<string, Promise<void>>();
  constructor(readonly directory: string) {}
  async init(): Promise<void> { await mkdir(join(this.directory, 'projects'), { recursive: true }); await mkdir(join(this.directory, 'jobs'), { recursive: true }); }
  private path(kind: string, id: string) { if (!/^[a-f0-9-]{36}$/i.test(id)) throw new Error('Invalid record ID.'); return join(this.directory, kind, id + '.json'); }
  private async put(kind: string, id: string, data: unknown): Promise<void> {
    const target = this.path(kind, id), snapshot = JSON.stringify(data, null, 2);
    const pending = (this.writes.get(target) ?? Promise.resolve()).catch(() => {}).then(async () => {
      const temporary = target + '.' + randomUUID() + '.tmp';
      await writeFile(temporary, snapshot, { mode: 0o600 });
      for (let attempt = 0; ; attempt++) {
        try { await rename(temporary, target); break; }
        catch (error) {
          if (attempt >= 4 || !['EPERM', 'EACCES', 'EBUSY'].includes((error as NodeJS.ErrnoException).code || '')) throw error;
          // Windows scanners and sync clients can briefly hold a replaced file.
          await delay(20 * (attempt + 1));
        }
      }
    });
    this.writes.set(target, pending);
    try { await pending; } finally { if (this.writes.get(target) === pending) this.writes.delete(target); }
  }
  async saveDocument(d: ProjectDocument): Promise<void> { await this.put('projects', d.id, withUml(documentSchema.parse(d))); }
  async getDocument(id: string): Promise<ProjectDocument | undefined> {
    try { return withUml(documentSchema.parse(JSON.parse(await readFile(this.path('projects', id), 'utf8')))); }
    catch (error) { if ((error as NodeJS.ErrnoException).code === 'ENOENT') return; throw error; }
  }
  async listDocuments() {
    const documents: ProjectDocument[] = [];
    for (const filename of await readdir(join(this.directory, 'projects'))) {
      if (!/^[a-f0-9-]{36}\.json$/i.test(filename)) continue;
      const d = await this.getDocument(filename.slice(0, -5)); if (d) documents.push(d);
    }
    return documents.sort((a, b) => b.createdAt.localeCompare(a.createdAt)).map(d => ({ id: d.id, title: d.overview.title, idea: d.idea, createdAt: d.createdAt, model: d.lifecycle.selectedModel, requirements: d.functionalRequirements.length + d.nonfunctionalRequirements.length }));
  }
  async saveJob(job: Job): Promise<void> { await this.put('jobs', job.id, job); }
  async getJob(id: string): Promise<Job | undefined> {
    try { return JSON.parse(await readFile(this.path('jobs', id), 'utf8')) as Job; }
    catch (error) { if ((error as NodeJS.ErrnoException).code === 'ENOENT') return; throw error; }
  }
  async recoverJobs(): Promise<void> {
    for (const file of await readdir(join(this.directory, 'jobs'))) {
      if (!/^[a-f0-9-]{36}\.json$/i.test(file)) continue;
      const job = await this.getJob(file.slice(0, -5));
      if (job && ['queued', 'running'].includes(job.status)) await this.saveJob({ ...job, status: 'failed', updatedAt: new Date().toISOString(), error: 'The app restarted during generation. Retry to generate a complete document.' });
    }
  }
}
