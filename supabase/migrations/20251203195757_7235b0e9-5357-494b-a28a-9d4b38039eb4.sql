-- Create subscription tier enum
CREATE TYPE public.subscription_tier AS ENUM ('free', 'premium');

-- Create user_subscriptions table to track premium status
CREATE TABLE public.user_subscriptions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL UNIQUE,
  tier subscription_tier NOT NULL DEFAULT 'free',
  created_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
  updated_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now()
);

-- Enable RLS
ALTER TABLE public.user_subscriptions ENABLE ROW LEVEL SECURITY;

-- RLS policies for user_subscriptions
CREATE POLICY "Users can view own subscription"
ON public.user_subscriptions FOR SELECT
USING (auth.uid() = user_id);

CREATE POLICY "Users can insert own subscription"
ON public.user_subscriptions FOR INSERT
WITH CHECK (auth.uid() = user_id);

-- Create api_usage table to track rate limits
CREATE TABLE public.api_usage (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL,
  endpoint TEXT NOT NULL,
  created_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now()
);

-- Enable RLS
ALTER TABLE public.api_usage ENABLE ROW LEVEL SECURITY;

-- RLS policy for api_usage (users can only see their own usage)
CREATE POLICY "Users can view own usage"
ON public.api_usage FOR SELECT
USING (auth.uid() = user_id);

-- Create index for efficient rate limit queries
CREATE INDEX idx_api_usage_user_endpoint_time 
ON public.api_usage (user_id, endpoint, created_at DESC);

-- Create security definer function to check rate limits
CREATE OR REPLACE FUNCTION public.check_rate_limit(
  _user_id UUID,
  _endpoint TEXT,
  _window_minutes INT DEFAULT 60
)
RETURNS TABLE (
  is_allowed BOOLEAN,
  current_count INT,
  max_allowed INT,
  tier subscription_tier
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  _tier subscription_tier;
  _max_requests INT;
  _request_count INT;
BEGIN
  -- Get user's subscription tier (default to 'free' if not found)
  SELECT COALESCE(us.tier, 'free') INTO _tier
  FROM public.user_subscriptions us
  WHERE us.user_id = _user_id;
  
  IF _tier IS NULL THEN
    _tier := 'free';
  END IF;
  
  -- Set max requests based on tier
  IF _tier = 'premium' THEN
    _max_requests := 100;
  ELSE
    _max_requests := 10;
  END IF;
  
  -- Count requests in the time window
  SELECT COUNT(*) INTO _request_count
  FROM public.api_usage au
  WHERE au.user_id = _user_id
    AND au.endpoint = _endpoint
    AND au.created_at > (now() - (_window_minutes || ' minutes')::INTERVAL);
  
  RETURN QUERY SELECT 
    _request_count < _max_requests,
    _request_count,
    _max_requests,
    _tier;
END;
$$;

-- Create function to record API usage (called from edge function)
CREATE OR REPLACE FUNCTION public.record_api_usage(
  _user_id UUID,
  _endpoint TEXT
)
RETURNS VOID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  INSERT INTO public.api_usage (user_id, endpoint)
  VALUES (_user_id, _endpoint);
  
  -- Clean up old records (older than 24 hours) to prevent table bloat
  DELETE FROM public.api_usage
  WHERE created_at < (now() - INTERVAL '24 hours');
END;
$$;

-- Create trigger for updated_at on user_subscriptions
CREATE TRIGGER update_user_subscriptions_updated_at
BEFORE UPDATE ON public.user_subscriptions
FOR EACH ROW
EXECUTE FUNCTION public.update_conversation_timestamp();