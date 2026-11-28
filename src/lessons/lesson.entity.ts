
import {
  Entity,
  PrimaryGeneratedColumn,
  Column,
  ManyToOne,
  JoinColumn,
  CreateDateColumn,
  UpdateDateColumn,
} from 'typeorm';

import { Course } from '../courses/course.entity';
import { Unit } from '../units/unit.entity';

@Entity('lessons')
export class Lesson {
  @PrimaryGeneratedColumn()
  id!: number;

  @Column({ type: 'int' })
  courseId!: number;

  @ManyToOne(() => Course, {
    nullable: false,
    onDelete: 'RESTRICT',
  })
  @JoinColumn({ name: 'courseId' })
  course!: Course;

  @Column({ type: 'int', nullable: true })
  unitId!: number | null;

  @ManyToOne(() => Unit, (unit) => unit.lessons, {
    nullable: true,
    onDelete: 'SET NULL',
  })
  @JoinColumn({ name: 'unitId' })
  unit!: Unit | null;

  @Column({
    type: 'varchar',
    length: 100,
    nullable: true,
  })
  sourceKey!: string | null;

  @Column({ length: 150 })
  title!: string;

  @Column({ type: 'text' })
  content!: string;

  @Column({ type: 'text', nullable: true })
  vocabulary!: string | null;

  @Column({ type: 'text', nullable: true })
  pronunciation!: string | null;

  @Column({ type: 'text', nullable: true })
  learningObjective!: string | null;

  @Column({ type: 'text', nullable: true })
  culturalNote!: string | null;

  @Column({ type: 'text', nullable: true })
  scenario!: string | null;

  @Column({ type: 'text', nullable: true })
  expression!: string | null;

  @Column({ type: 'text', nullable: true })
  meaning!: string | null;

  @Column({ type: 'int', default: 15 })
  xpReward!: number;

  @Column({ type: 'int', default: 5 })
  coinReward!: number;

  @Column({ type: 'int', default: 1 })
  lessonOrder!: number;

  @Column({ type: 'boolean', default: true })
  isPublished!: boolean;

  @CreateDateColumn()
  createdAt!: Date;

  @UpdateDateColumn()
  updatedAt!: Date;
}
