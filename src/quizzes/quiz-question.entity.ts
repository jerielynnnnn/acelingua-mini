import {
  Entity,
  PrimaryGeneratedColumn,
  Column,
  ManyToOne,
  JoinColumn,
  CreateDateColumn,
} from 'typeorm';

import { Lesson } from '../lessons/lesson.entity';

@Entity('quiz_questions')
export class QuizQuestion {
  @PrimaryGeneratedColumn()
  id!: number;

  @Column({ type: 'int' })
  lessonId!: number;

  @ManyToOne(() => Lesson, {
    nullable: false,
    onDelete: 'CASCADE',
  })
  @JoinColumn({ name: 'lessonId' })
  lesson!: Lesson;

  @Column({
    type: 'varchar',
    length: 120,
    nullable: true,
  })
  sourceKey!: string | null;

  @Column({ type: 'int', nullable: true })
  questionOrder!: number | null;

  @Column({ type: 'text' })
  question!: string;

  @Column({ type: 'simple-json' })
  options!: string[];

  @Column({ type: 'int' })
  correctIndex!: number;

  @Column({ type: 'boolean', default: true })
  isActive!: boolean;

  @Column({ type: 'text', nullable: true })
  explanation!: string | null;

  @CreateDateColumn()
  createdAt!: Date;
}
