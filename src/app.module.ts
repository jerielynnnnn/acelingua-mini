import { Module } from '@nestjs/common';
import { ConfigModule, ConfigService } from '@nestjs/config';
import { TypeOrmModule } from '@nestjs/typeorm';

import { AppController } from './app.controller';
import { AppService } from './app.service';

import { UsersModule } from './users/users.module';
import { AuthModule } from './auth/auth.module';
import { CoursesModule } from './courses/courses.module';
import { LessonsModule } from './lessons/lessons.module';
import { UnitsModule } from './units/units.module';
import { EnrollmentsModule } from './enrollments/enrollments.module';
import { QuizzesModule } from './quizzes/quizzes.module';
import { ProgressionModule } from './progression/progression.module';

@Module({
  imports: [
    ConfigModule.forRoot({
      isGlobal: true,
    }),

    TypeOrmModule.forRootAsync({
      inject: [ConfigService],
      useFactory: (config: ConfigService) => ({
        type: 'mysql' as const,

        host: config.getOrThrow<string>('DB_HOST'),
        port: Number(config.getOrThrow<string>('DB_PORT')),

        username: config.getOrThrow<string>('DB_USERNAME'),

        password: config.getOrThrow<string>('DB_PASSWORD'),

        database: config.getOrThrow<string>('DB_NAME'),

        autoLoadEntities: true,

        // Keep disabled to protect existing data.
        synchronize: false,
      }),
    }),

    UsersModule,
    ProgressionModule,
    AuthModule,
    CoursesModule,
    UnitsModule,
    LessonsModule,
    EnrollmentsModule,
    QuizzesModule,
  ],

  controllers: [AppController],
  providers: [AppService],
})
export class AppModule {}
