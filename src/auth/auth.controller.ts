import { Body, ConflictException, Controller, Get, HttpCode, Post, UnauthorizedException } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { InjectDataSource } from '@nestjs/typeorm';
import { Throttle } from '@nestjs/throttler';
import { IsEmail, IsString, Length } from 'class-validator';
import { DataSource, QueryFailedError } from 'typeorm';
import { readConfig } from '../config.js';
import { Institution, User } from '../database/entities.js';
import { CurrentUser, Public } from './auth.guard.js';
import type { AuthUser, TokenPayload } from './auth.guard.js';
import { hashPassword, verifyPassword } from './password.js';

export class RegisterDto {
  @IsString() @Length(1, 120) institutionName: string;
  @IsString() @Length(1, 120) name: string;
  @IsEmail() email: string;
  @IsString() @Length(8, 200) password: string;
}

export class LoginDto {
  @IsEmail() email: string;
  @IsString() @Length(1, 200) password: string;
}

export const isDuplicate = (e: unknown) =>
  e instanceof QueryFailedError && (e.driverError as { code?: string }).code === '23505';

const authLimit = { default: { limit: () => readConfig().authRateLimit, ttl: 60_000 } };

@Controller('auth')
export class AuthController {
  constructor(@InjectDataSource() private readonly db: DataSource, private readonly jwt: JwtService) {}

  /** Creates an institution and its first admin. */
  @Public() @Throttle(authLimit) @Post('register')
  async register(@Body() body: RegisterDto) {
    const passwordHash = await hashPassword(body.password);
    try {
      const user = await this.db.transaction(async (tx) => {
        const institution = await tx.save(tx.create(Institution, { name: body.institutionName }));
        return tx.save(
          tx.create(User, {
            institutionId: institution.id, name: body.name, email: body.email.toLowerCase(), passwordHash, role: 'admin',
          }),
        );
      });
      return this.token(user);
    } catch (e) {
      if (isDuplicate(e)) throw new ConflictException('That email is already registered');
      throw e;
    }
  }

  @Public() @Throttle(authLimit) @Post('login') @HttpCode(200)
  async login(@Body() body: LoginDto) {
    const user = await this.db.getRepository(User)
      .createQueryBuilder('u')
      .addSelect('u.passwordHash')
      .where('u.email = :email', { email: body.email.toLowerCase() })
      .getOne();
    if (!user || !(await verifyPassword(body.password, user.passwordHash))) {
      throw new UnauthorizedException('Wrong email or password');
    }
    return this.token(user);
  }

  @Get('me')
  me(@CurrentUser() user: AuthUser) {
    return user;
  }

  private async token(user: User) {
    const payload: TokenPayload = { sub: user.id, inst: user.institutionId, role: user.role };
    return { token: await this.jwt.signAsync(payload), role: user.role };
  }
}
