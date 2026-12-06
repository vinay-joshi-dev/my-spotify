import { Injectable, Logger, OnModuleDestroy } from '@nestjs/common';
import { Queue } from 'bullmq';
import { Redis } from 'ioredis';

export interface AudioTranscodeJobData {
  uploadJobId: string;
  trackId: string;
  originalKey: string;
}

@Injectable()
export class QueueProducerService implements OnModuleDestroy {
  private readonly logger = new Logger(QueueProducerService.name);
  private connection: Redis | null = null;
  private audioQueue: Queue<AudioTranscodeJobData> | null = null;

  private getQueue(): Queue<AudioTranscodeJobData> | null {
    if (this.audioQueue) return this.audioQueue;
    const redisUrl = process.env.REDIS_URL;
    if (!redisUrl) return null;

    try {
      this.connection = new Redis(redisUrl, {
        maxRetriesPerRequest: null,
        lazyConnect: true,
        retryStrategy: (times: number) => (times > 2 ? null : 500),
      });
      this.connection.on('error', (err: Error) => {
        this.logger.warn(`Redis connection unavailable: ${err.message}`);
      });
      this.audioQueue = new Queue<AudioTranscodeJobData>('audio-transcode', {
        connection: this.connection,
        defaultJobOptions: {
          attempts: 3,
          backoff: { type: 'exponential', delay: 2000 },
          removeOnComplete: 100,
          removeOnFail: 200,
        },
      });
      return this.audioQueue;
    } catch (err) {
      this.logger.warn(`Could not initialize BullMQ queue: ${String(err)}`);
      return null;
    }
  }

  async enqueueAudioTranscode(data: AudioTranscodeJobData): Promise<boolean> {
    const queue = this.getQueue();
    if (!queue || !this.connection) {
      return false;
    }
    try {
      if (this.connection.status === 'wait') {
        await this.connection.connect();
      }
      await queue.add('transcode', data, { jobId: data.uploadJobId });
      return true;
    } catch (err) {
      this.logger.warn(`BullMQ enqueue failed (worker offline or Redis down): ${String(err)}`);
      return false;
    }
  }

  async onModuleDestroy(): Promise<void> {
    await this.audioQueue?.close().catch(() => undefined);
    await this.connection?.quit().catch(() => undefined);
  }
}
