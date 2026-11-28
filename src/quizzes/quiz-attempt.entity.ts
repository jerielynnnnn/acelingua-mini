
import {
  Entity,
  PrimaryGeneratedColumn,
  Column,
  ManyToOne,
  JoinColumn,
  CreateDateColumn,
} from 'typeorm';

import { User } from '../users/user.entity';
import { Lesson } from '../lessons/lesson.entity';

@Entity('quiz_attempts')
export class QuizAttempt {
  @PrimaryGeneratedColumn()
  id!: number;

  @Column({ type: 'int' })
  userId!: number;

  @ManyToOne(() => User, {
    nullable: false,
    onDelete: 'CASCADE',
  })
  @JoinColumn({ name: 'userId' })
  user!: User;

  @Column({ type: 'int' })
  lessonId!: number;

  @ManyToOne(() => Lesson, {
    nullable: false,
    onDelete: 'RESTRICT',
  })
  @JoinColumn({ name: 'lessonId' })
  lesson!: Lesson;

  @Column({ type: 'int' })
  score!: number;

  @Column({ type: 'int' })
  totalQuestions!: number;

  @Column({ type: 'int' })
  percentage!: number;

  @Column({ type: 'boolean', default: false })
  passed!: boolean;

  @CreateDateColumn()
  completedAt!: Date;
}
