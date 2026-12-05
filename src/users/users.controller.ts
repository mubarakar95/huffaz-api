import { Body, ConflictException, Controller, Get, Post } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { IsEmail, IsIn, IsString, Length } from 'class-validator';
import { Repository } from 'typeorm';
import { ActivityService } from '../activity/activity.service.js';
import { isDuplicate } from '../auth/auth.controller.js';
import { CurrentUser, Roles } from '../auth/auth.guard.js';
import type { AuthUser } from '../auth/auth.guard.js';
import { hashPassword } from '../auth/password.js';
import { User } from '../database/entities.js';

export class CreateUserDto {
  @IsString() @Length(1, 120) name: string;
  @IsEmail() email: string;
  @IsString() @Length(8, 200) password: string;
  @IsIn(['teacher', 'parent']) role: 'teacher' | 'parent';
}

@Controller('users')
@Roles('admin')
export class UsersController {
  constructor(
    @InjectRepository(User) private readonly users: Repository<User>,
    private readonly activity: ActivityService,
  ) {}

  @Post()
  async create(@CurrentUser() actor: AuthUser, @Body() body: CreateUserDto) {
    const { password, ...rest } = body;
    try {
      const { identifiers } = await this.users.insert({
        ...rest,
        email: body.email.toLowerCase(),
        institutionId: actor.institutionId,
        passwordHash: await hashPassword(password),
      });
      const id = identifiers[0]!.id as string;
      await this.activity.record(actor, `${body.role}.created`, id);
      return { id };
    } catch (e) {
      if (isDuplicate(e)) throw new ConflictException('That email is already registered');
      throw e;
    }
  }

  @Get()
  list(@CurrentUser() actor: AuthUser) {
    return this.users.find({ where: { institutionId: actor.institutionId }, order: { name: 'ASC' } });
  }
}
