import { Injectable, OnModuleDestroy, OnModuleInit } from '@nestjs/common';
import { prisma, ensureDatabaseExtensions } from '@sonora/database';

@Injectable()
export class PrismaService implements OnModuleInit, OnModuleDestroy {
  public readonly client = prisma;

  async onModuleInit(): Promise<void> {
    await this.client.$connect();
    await ensureDatabaseExtensions(this.client);
  }

  async onModuleDestroy(): Promise<void> {
    await this.client.$disconnect();
  }
}
