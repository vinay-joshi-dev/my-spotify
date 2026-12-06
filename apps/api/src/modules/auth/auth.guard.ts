import {
  CanActivate,
  ExecutionContext,
  ForbiddenException,
  Inject,
  Injectable,
  SetMetadata,
  UnauthorizedException,
  createParamDecorator,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import type { FastifyRequest } from 'fastify';
import { getAuth } from './better-auth.js';
import { PrismaService } from '../../common/prisma.service.js';
import type { UserRole } from '@sonora/shared';

export interface AuthenticatedUser {
  id: string;
  email: string;
  name: string;
  username: string | null;
  image: string | null;
  role: UserRole;
  sessionId: string;
}

export const ROLES_KEY = 'sonora_roles';
export const Roles = (...roles: UserRole[]) => SetMetadata(ROLES_KEY, roles);

export const CurrentUser = createParamDecorator(
  (_data: unknown, ctx: ExecutionContext): AuthenticatedUser | null => {
    const req = ctx.switchToHttp().getRequest<FastifyRequest & { sonoraUser?: AuthenticatedUser | null }>();
    return req.sonoraUser ?? null;
  }
);

function buildHeaders(req: FastifyRequest): Headers {
  const headers = new Headers();
  for (const [key, value] of Object.entries(req.headers)) {
    if (Array.isArray(value)) {
      for (const item of value) headers.append(key, item);
    } else if (typeof value === 'string') {
      headers.set(key, value);
    }
  }
  return headers;
}

async function resolveUserFromRequest(
  req: FastifyRequest,
  prisma: PrismaService
): Promise<AuthenticatedUser | null> {
  const auth = getAuth();
  const sessionResult = await auth.api.getSession({
    headers: buildHeaders(req),
  });
  if (!sessionResult?.user) return null;

  const dbUser = await prisma.client.user.findUnique({
    where: { id: sessionResult.user.id },
    select: {
      id: true,
      email: true,
      name: true,
      username: true,
      image: true,
      role: true,
      isBanned: true,
    },
  });

  if (!dbUser || dbUser.isBanned) return null;

  return {
    id: dbUser.id,
    email: dbUser.email,
    name: dbUser.name,
    username: dbUser.username,
    image: dbUser.image,
    role: dbUser.role,
    sessionId: sessionResult.session.id,
  };
}

@Injectable()
export class AuthGuard implements CanActivate {
  constructor(@Inject(PrismaService) private readonly prisma: PrismaService) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const req = context
      .switchToHttp()
      .getRequest<FastifyRequest & { sonoraUser?: AuthenticatedUser | null }>();

    const user = await resolveUserFromRequest(req, this.prisma);
    if (!user) {
      throw new UnauthorizedException('Authentication required');
    }
    req.sonoraUser = user;
    return true;
  }
}

@Injectable()
export class OptionalAuthGuard implements CanActivate {
  constructor(@Inject(PrismaService) private readonly prisma: PrismaService) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const req = context
      .switchToHttp()
      .getRequest<FastifyRequest & { sonoraUser?: AuthenticatedUser | null }>();
    try {
      req.sonoraUser = await resolveUserFromRequest(req, this.prisma);
    } catch {
      req.sonoraUser = null;
    }
    return true;
  }
}

@Injectable()
export class RolesGuard implements CanActivate {
  constructor(@Inject(Reflector) private readonly reflector: Reflector) {}

  canActivate(context: ExecutionContext): boolean {
    const requiredRoles = this.reflector.getAllAndOverride<UserRole[]>(ROLES_KEY, [
      context.getHandler(),
      context.getClass(),
    ]);
    if (!requiredRoles || requiredRoles.length === 0) return true;

    const req = context
      .switchToHttp()
      .getRequest<FastifyRequest & { sonoraUser?: AuthenticatedUser | null }>();
    const user = req.sonoraUser;
    if (!user) {
      throw new UnauthorizedException('Authentication required');
    }
    if (!requiredRoles.includes(user.role)) {
      throw new ForbiddenException('Insufficient role permissions');
    }
    return true;
  }
}
