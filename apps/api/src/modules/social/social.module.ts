import { Module } from '@nestjs/common';
import { SocialController } from './social.controller.js';
import { RealtimeGateway } from './realtime.gateway.js';

@Module({
  controllers: [SocialController],
  providers: [RealtimeGateway],
  exports: [RealtimeGateway],
})
export class SocialModule {}
