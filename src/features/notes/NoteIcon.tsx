import { Rocket, Lightbulb, Target, Flag, Star, Heart, Flame, Zap, Sparkles, Trophy, Medal, Crown, CircleCheck, CircleDot, Circle, Clock, Hourglass, Calendar, Timer, AlarmClock, Bell, Inbox, Send, Archive, Bookmark, BookOpen, Library, GraduationCap, PenLine, Pencil, Brush, Palette, Code, Terminal, Bug, Wrench, Hammer, Settings, Cpu, Database, Cloud, Server, Globe, Map, Compass, Plane, Car, House, Building2, Briefcase, Wallet, PiggyBank, ShoppingCart, Gift, Coffee, Utensils, Apple, Leaf, Sprout, TreePine, Sun, Moon, CloudRain, Snowflake, Music, Headphones, Camera, Film, Gamepad2, Dumbbell, Bike, Smile, Laugh, Frown, Users, User, MessageCircle, Mail, Phone, Lock, Key, Shield, Eye, Search, Filter, ChartBar, ChartPie, TrendingUp, Layers, Package, Box, Puzzle, Brain, Atom, FlaskConical, Microscope, Stethoscope, Pill, Paperclip, Pin, Tag, Hash, Link, Anchor, Feather, Ghost, Cat, Dog, Bird, Fish, Rabbit, Snail, Turtle, Pause, Play, Ban, CircleAlert, CircleHelp, Hand, ThumbsUp, type LucideIcon } from 'lucide-react';
import { LINE_PREFIX, type LineIcon } from './icons';

/** Each line icon of the library (icons.ts), imported by name so only these are bundled. */
const LINES: Record<LineIcon, LucideIcon> = { Rocket, Lightbulb, Target, Flag, Star, Heart, Flame, Zap, Sparkles, Trophy, Medal, Crown, CircleCheck, CircleDot, Circle, Clock, Hourglass, Calendar, Timer, AlarmClock, Bell, Inbox, Send, Archive, Bookmark, BookOpen, Library, GraduationCap, PenLine, Pencil, Brush, Palette, Code, Terminal, Bug, Wrench, Hammer, Settings, Cpu, Database, Cloud, Server, Globe, Map, Compass, Plane, Car, House, Building2, Briefcase, Wallet, PiggyBank, ShoppingCart, Gift, Coffee, Utensils, Apple, Leaf, Sprout, TreePine, Sun, Moon, CloudRain, Snowflake, Music, Headphones, Camera, Film, Gamepad2, Dumbbell, Bike, Smile, Laugh, Frown, Users, User, MessageCircle, Mail, Phone, Lock, Key, Shield, Eye, Search, Filter, ChartBar, ChartPie, TrendingUp, Layers, Package, Box, Puzzle, Brain, Atom, FlaskConical, Microscope, Stethoscope, Pill, Paperclip, Pin, Tag, Hash, Link, Anchor, Feather, Ghost, Cat, Dog, Bird, Fish, Rabbit, Snail, Turtle, Pause, Play, Ban, CircleAlert, CircleHelp, Hand, ThumbsUp };

/** A board's or a lane's icon: an emoji, or a line icon ("i:<Name>") drawn in the colour around it. */
export default function NoteIcon({ value, size = 16, className = '' }: { value: string; size?: number; className?: string }) {
  if (value.startsWith(LINE_PREFIX)) {
    const Icon = LINES[value.slice(LINE_PREFIX.length) as LineIcon];
    if (Icon) return <Icon size={size} strokeWidth={2} className={`inline-block shrink-0 ${className}`} aria-hidden />;
  }
  return <span className={`inline-block leading-none ${className}`} style={{ fontSize: size }} aria-hidden>{value}</span>;
}
