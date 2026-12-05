import { Body, Controller, Get, Param, ParseUUIDPipe, Post } from '@nestjs/common';
import { IsIn, IsISO8601, IsNumber, IsOptional, IsString, IsUUID, Length, Matches, Max, Min } from 'class-validator';
import { CurrentUser, Roles } from '../auth/auth.guard.js';
import type { AuthUser } from '../auth/auth.guard.js';
import { TRACKS } from '../database/entities.js';
import type { Track } from '../database/entities.js';
import { StudentsService } from './students.service.js';

export class CreateStudentDto {
  @IsString() @Length(1, 120) name: string;
  @IsOptional() @IsUUID() teacherId?: string;
  @IsOptional() @IsUUID() parentId?: string;
}

export class LogLessonDto {
  @IsIn(TRACKS) track: Track;
  @IsNumber({ maxDecimalPlaces: 2 }) @Min(0.25) @Max(604) pages: number;
  @IsOptional() @Matches(/^\d{4}-\d{2}-\d{2}$/) @IsISO8601({ strict: true }) day?: string;
}

@Controller('students')
export class StudentsController {
  constructor(private readonly students: StudentsService) {}

  @Get()
  list(@CurrentUser() user: AuthUser) {
    return this.students.list(user);
  }

  @Roles('admin') @Post()
  create(@CurrentUser() user: AuthUser, @Body() body: CreateStudentDto) {
    return this.students.create(user, body);
  }

  @Roles('admin', 'teacher') @Post(':id/logs')
  log(@CurrentUser() user: AuthUser, @Param('id', ParseUUIDPipe) id: string, @Body() body: LogLessonDto) {
    return this.students.logLesson(user, id, body);
  }

  @Get(':id/logs')
  recent(@CurrentUser() user: AuthUser, @Param('id', ParseUUIDPipe) id: string) {
    return this.students.recent(user, id);
  }

  @Get(':id/summary')
  summary(@CurrentUser() user: AuthUser, @Param('id', ParseUUIDPipe) id: string) {
    return this.students.summary(user, id);
  }
}
