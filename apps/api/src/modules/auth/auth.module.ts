import { Global, Module } from '@nestjs/common';
import { AuthController } from './auth.controller.js';
import { AuthGuard, OptionalAuthGuard, RolesGuard } from './auth.guard.js';

@Global()
@Module({
  controllers: [AuthController],
  providers: [AuthGuard, OptionalAuthGuard, RolesGuard],
  exports: [AuthGuard, OptionalAuthGuard, RolesGuard],
})
export class AuthModule {}
