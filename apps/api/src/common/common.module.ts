import { Global, Module } from '@nestjs/common';
import { PrismaService } from './prisma.service.js';
import { StorageService } from './storage.service.js';
import { QueueProducerService } from './queue-producer.service.js';

@Global()
@Module({
  providers: [PrismaService, StorageService, QueueProducerService],
  exports: [PrismaService, StorageService, QueueProducerService],
})
export class CommonModule {}
