
import {
  Entity,
  PrimaryGeneratedColumn,
  Column,
  CreateDateColumn,
} from 'typeorm';

@Entity('users')
export class User {
  @PrimaryGeneratedColumn()
  id!: number;

  @Column({ length: 100 })
  username!: string;

  @Column({ unique: true, length: 190 })
  email!: string;

  @Column({ name: 'password_hash', select: false })
  passwordHash!: string;

  @Column({
    type: 'varchar',
    length: 20,
    default: 'student',
  })
  role!: string;

  @CreateDateColumn({ name: 'created_at' })
  createdAt!: Date;
}
